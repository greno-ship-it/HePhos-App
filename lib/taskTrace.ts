// Diagnostic breadcrumb for the background-location TaskManager task (INSTRUMENT-001, build 9).
// NOT a fix — pure observation. Writes to the SAME sqlite DB (hephos_pro.db) the observation queue
// uses, as a second table.
//
// ★ WHY sqlite and not a log or the keychain: expo-sqlite sets no NSFileProtection, so the DB file
// inherits CompleteUntilFirstUserAuthentication (~AfterFirstUnlock) — it IS writable while the
// device is LOCKED. SecureStore's default is WHEN_UNLOCKED — unreadable while locked. So a trace
// row written BEFORE the task's first keychain touch survives even a locked wake that then dies at
// that touch. That asymmetry is the whole instrument.
//
// ★ Every function here is best-effort and swallows ALL errors: a trace failure must NEVER affect
// capture. Nothing in this module throws.

import * as SQLite from 'expo-sqlite';

const DB_NAME = 'hephos_pro.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS task_trace (
           id           INTEGER PRIMARY KEY AUTOINCREMENT,
           ts           TEXT NOT NULL,
           n_locations  INTEGER,
           keychain_ok  INTEGER,
           clocked_in   INTEGER,
           note         TEXT
         );`,
      );
      return db;
    })();
  }
  return dbPromise;
}

export interface TaskTraceRow {
  id: number;
  ts: string;
  n_locations: number | null;
  keychain_ok: number | null;
  clocked_in: number | null;
  note: string | null;
}

/** 2.1 — the FIRST write: the task fired. Returns the new row id (or null on any failure). */
export async function traceFire(nLocations: number | null): Promise<number | null> {
  try {
    const db = await getDb();
    const res = await db.runAsync(
      `INSERT INTO task_trace (ts, n_locations, keychain_ok, clocked_in, note)
       VALUES (?, ?, NULL, NULL, 'task_fired')`,
      new Date().toISOString(),
      nLocations,
    );
    return res.lastInsertRowId ?? null;
  } catch {
    return null;
  }
}

/** 2.2 — the keychain read SUCCEEDED: record ok + the clocked-in value it returned. */
export async function traceKeychainOk(id: number | null, clockedIn: boolean): Promise<void> {
  if (id == null) return;
  try {
    const db = await getDb();
    await db.runAsync(
      `UPDATE task_trace SET keychain_ok = 1, clocked_in = ? WHERE id = ?`,
      clockedIn ? 1 : 0,
      id,
    );
  } catch {
    /* best-effort */
  }
}

/** 2.2 — the keychain read THREW (the locked-phone signature): record it + the message. */
export async function traceKeychainThrew(id: number | null, message: string): Promise<void> {
  if (id == null) return;
  try {
    const db = await getDb();
    await db.runAsync(
      `UPDATE task_trace SET keychain_ok = 0, note = ? WHERE id = ?`,
      'keychain_threw: ' + message,
      id,
    );
  } catch {
    /* best-effort */
  }
}

/** 2.3 — the branch the task took before exit. Guarded on note='task_fired' so it never clobbers
 *  a 'keychain_threw: …' note (keychain_ok already distinguishes the throw regardless). */
export async function traceBranch(id: number | null, note: string): Promise<void> {
  if (id == null) return;
  try {
    const db = await getDb();
    await db.runAsync(
      `UPDATE task_trace SET note = ? WHERE id = ? AND note = 'task_fired'`,
      note,
      id,
    );
  } catch {
    /* best-effort */
  }
}

/** 2.4 — capture-lifecycle breadcrumb (INSTRUMENT-001, B-4 controller). A standalone row (no
 *  keychain/clock columns) recording WHO changed capture desired-state or re-armed, and when.
 *  note = 'lifecycle: <event> <detail>'. The next field test must show who stopped capture. */
export async function traceLifecycle(event: string, detail: string): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO task_trace (ts, n_locations, keychain_ok, clocked_in, note)
       VALUES (?, NULL, NULL, NULL, ?)`,
      new Date().toISOString(),
      `lifecycle: ${event} ${detail}`,
    );
  } catch {
    /* best-effort */
  }
}

/** The debug view's reader: most recent rows first. Never throws. */
export async function readRecentTraces(limit = 50): Promise<TaskTraceRow[]> {
  try {
    const db = await getDb();
    return await db.getAllAsync<TaskTraceRow>(
      `SELECT id, ts, n_locations, keychain_ok, clocked_in, note
       FROM task_trace ORDER BY id DESC LIMIT ?`,
      limit,
    );
  } catch {
    return [];
  }
}
