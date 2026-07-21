// One-time keychain accessibility migration (PRESENCE-FIX-001).
//
// ★ WHY THIS MODULE MUST EXIST: on iOS, kSecAttrAccessible is fixed AT WRITE TIME. Adding
// { keychainAccessible: AFTER_FIRST_UNLOCK } to the write calls only affects NEW writes — every
// key already on an installed device stays WHEN_UNLOCKED forever. Without this migration the
// entire fix is a no-op for existing users until they happen to re-login / re-punch.
//
// ★ CRASH SAFETY (the hard requirement): a naive delete→rewrite loses the value outright if the
// process dies between the two steps — that would sign the user out, or worse, drop the clocked-in
// flag. So each key is migrated through a BACKUP copy written under the NEW accessibility class
// BEFORE the original is deleted:
//
//     1. backup := read(KEY)                  (skip entirely if absent)
//     2. write(BACKUP_KEY, backup)            ← value now exists in TWO places
//     3. delete(KEY)                          ← safe: backup holds it
//     4. write(KEY, backup)                   ← re-created under AFTER_FIRST_UNLOCK
//     5. delete(BACKUP_KEY)
//     6. mark(KEY) done
//
// At EVERY interruption point the value survives in at least one of KEY / BACKUP_KEY. The
// recover() step below runs first on each attempt and repairs a half-finished key before the
// normal path touches it. There is no window where a key is deleted-but-not-rewritten.
//
// ★ ONLY RUNS UNLOCKED. Every step needs keychain WRITE access, which requires an unlocked
// device. Called from App.tsx once the app is foregrounded. If any read comes back
// 'unavailable' we abort cleanly and retry on the next foreground — never a partial pass.
//
// ★ IDEMPOTENT. Per-key done-markers (themselves AFTER_FIRST_UNLOCK) make re-runs free, and a
// key that is absent is marked done without being written — we never CREATE a key that the user
// did not already have.

import { CLOCK_FLAG_KEY } from './backgroundLocation';
import { CACHE_KEY as POLICY_CACHE_KEY } from './policy';
import { deleteSecure, readSecure, writeSecure } from './secureStoreAccess';
import { ACCESS_KEY, REFRESH_KEY } from './token';

/** The four load-bearing keys. Order is deliberate: the clock flag first, because it is the
 *  one that gates capture, then auth, then the (cheapest to lose) policy cache. */
const KEYS: readonly string[] = [CLOCK_FLAG_KEY, ACCESS_KEY, REFRESH_KEY, POLICY_CACHE_KEY];

const MIGRATION_VERSION = 'afu_v1';
const donePrefix = (key: string) => `__mig_${MIGRATION_VERSION}_done__${key}`;
const backupPrefix = (key: string) => `__mig_${MIGRATION_VERSION}_bak__${key}`;

export interface MigrationResult {
  migrated: string[];   // keys re-written under AFTER_FIRST_UNLOCK
  skippedAbsent: string[]; // keys the user does not have (marked done, never created)
  alreadyDone: string[];
  deferred: string[];   // keychain unavailable — retry on next foreground
  recovered: string[];  // keys repaired from a backup left by an interrupted run
}

/**
 * Repair a key left half-migrated by an interrupted run.
 * If a backup exists, it is the authoritative copy: ensure KEY holds it, then drop the backup.
 * Returns true if a repair was performed.
 */
async function recover(key: string): Promise<boolean> {
  const bak = await readSecure(backupPrefix(key));
  if (bak.status !== 'ok' || bak.value === null) return false;

  // A backup survived ⇒ we died somewhere between step 2 and step 5. The backup was written
  // under the NEW class, so simply (re)writing KEY from it completes the migration.
  await writeSecure(key, bak.value);
  await deleteSecure(backupPrefix(key));
  await writeSecure(donePrefix(key), '1');
  return true;
}

/** Migrate ONE key. Returns which bucket it landed in. */
async function migrateKey(
  key: string,
): Promise<'migrated' | 'absent' | 'done' | 'deferred' | 'recovered'> {
  // 0. Repair first — an interrupted previous run takes precedence over everything.
  if (await recover(key)) return 'recovered';

  const done = await readSecure(donePrefix(key));
  if (done.status === 'unavailable') return 'deferred';
  if (done.value === '1') return 'done';

  // 1. Read the current value.
  const cur = await readSecure(key);
  if (cur.status === 'unavailable') return 'deferred'; // locked — try again next foreground
  if (cur.value === null) {
    // Key does not exist. Nothing to re-write; mark done so we stop checking. We deliberately
    // do NOT create it — a user with no clocked-in flag must not gain one here.
    await writeSecure(donePrefix(key), '1');
    return 'absent';
  }

  // 2-5. Backup → delete → rewrite under AFTER_FIRST_UNLOCK → drop backup.
  await writeSecure(backupPrefix(key), cur.value);
  await deleteSecure(key);
  await writeSecure(key, cur.value);
  await deleteSecure(backupPrefix(key));

  // 6. Mark done last, so an interruption before this point simply re-runs (idempotent).
  await writeSecure(donePrefix(key), '1');
  return 'migrated';
}

/**
 * Run the migration. Safe to call on every foreground; returns quickly once complete.
 * Never throws — a failure just defers the affected key to the next attempt.
 */
export async function migrateSecureStoreAccessibility(): Promise<MigrationResult> {
  const result: MigrationResult = {
    migrated: [], skippedAbsent: [], alreadyDone: [], deferred: [], recovered: [],
  };

  for (const key of KEYS) {
    try {
      switch (await migrateKey(key)) {
        case 'migrated':  result.migrated.push(key); break;
        case 'absent':    result.skippedAbsent.push(key); break;
        case 'done':      result.alreadyDone.push(key); break;
        case 'recovered': result.recovered.push(key); break;
        case 'deferred':  result.deferred.push(key); break;
      }
    } catch (e) {
      // A native failure mid-key: the backup (if any) still holds the value and recover()
      // will finish the job on the next pass. Defer, never lose.
      result.deferred.push(key);
      console.warn(`[secureStoreMigration] deferred ${key}:`, e);
    }
  }
  return result;
}
