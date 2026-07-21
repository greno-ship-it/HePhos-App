// Punch queue — PURE offline core for clock-in / clock-out (PRESENCE-FIX-002).
//
// ★ THE GOVERNING PRINCIPLE: the punch button is the TRACKING SWITCH, and it is LOCALLY
// AUTHORITATIVE. Pressing it takes effect immediately, with or without network. The server
// punch record is authoritative for TIME and PAY only, and syncs later. Consent is the
// button press, never the server ack. This queue exists so that "later" is guaranteed.
//
// ★ WHY THIS IS STRICTER THAN THE OBSERVATION QUEUE: a dropped GPS point is a gap in a map.
// A dropped punch is someone's PAY and their CONSENT record. So punches are never silently
// abandoned after N attempts — there is no maxAttempts exclusion here. Transient failures
// retry indefinitely with capped backoff; terminal (4xx) rejections stop auto-retrying but
// STAY IN THE QUEUE, flagged, so a human can see them. Nothing is ever deleted by timeout.
//
// ── THE ID RECONCILIATION PROBLEM ────────────────────────────────────────────────────────
// The server API is two calls: POST /time-entries/clock-in (returns the new entry id) and
// POST /time-entries/{id}/clock-out. So a clock-out NEEDS the id the server assigned at
// clock-in. Offline, that id does not exist yet.
//
// Solution: a shift started offline gets a CLIENT-generated id, prefixed `local:`. Both the
// clock-in and the clock-out rows carry the SAME `local_entry_id`. The clock-in row doubles
// as the mapping holder — when it syncs, we write the server's real id onto it as
// `server_entry_id`. The clock-out then resolves its target by looking up its sibling.
//
//   offline clock-in   → PunchItem{ kind:'clock_in',  local_entry_id:'local:abc' }
//   offline clock-out  → PunchItem{ kind:'clock_out', local_entry_id:'local:abc' }
//   sync clock-in      → server says id='9f3e…'  ⇒ clock_in.server_entry_id='9f3e…'
//   sync clock-out     → resolve 'local:abc' via sibling ⇒ POST /time-entries/9f3e…/clock-out
//
// ONE shift, ONE server entry — not two orphans. A clock-out whose sibling has not synced yet
// is BLOCKED, not failed: it is skipped without burning an attempt and retried next pass.
//
// An ONLINE clock-in never enters this queue, so a later offline clock-out carries the real
// server id directly (no `local:` prefix) and needs no resolution. Both cases are handled by
// resolveTargetEntryId() below.

import {
  classifyUploadError,
  selectResettable,
  type FailureKind,
  type QueueStatus,
} from './syncQueue';

export type PunchKind = 'clock_in' | 'clock_out';

/** Client-generated ids are prefixed so "needs resolution" is decidable without extra state. */
export const LOCAL_ID_PREFIX = 'local:';
export const isLocalEntryId = (id: string): boolean => id.startsWith(LOCAL_ID_PREFIX);

export interface PunchItem {
  client_key: string;          // uuid → server idempotency key. NEVER regenerated on retry.
  kind: PunchKind;
  occurred_at: string;         // ISO — the device clock AT THE PRESS. The real punch time.
  local_entry_id: string;      // clock_in: the entry it OPENS. clock_out: the entry it CLOSES.
  server_entry_id?: string;    // filled on a clock_in once synced — this IS the mapping.
  project_id?: string | null;
  tz?: string | null;
  lat?: number | null;
  lng?: number | null;
  status: QueueStatus;
  attempts: number;
  last_error?: string;
  failure_kind?: FailureKind;
}

export interface PunchStorage {
  all(): Promise<PunchItem[]>;
  get(clientKey: string): Promise<PunchItem | null>;
  upsert(item: PunchItem): Promise<void>;
}

/** Result of syncing ONE punch. `serverEntryId` is set only for a successful clock_in. */
export interface PunchSyncResult {
  serverEntryId?: string;
}

/** Sync driver: deliver ONE punch. MUST throw (ideally UploadError) on failure so we retry. */
export type SyncPunchFn = (item: PunchItem, resolvedEntryId: string | null) => Promise<PunchSyncResult>;

/** Idempotent enqueue: a repeat client_key returns the existing item unchanged. */
export async function enqueuePunch(
  storage: PunchStorage,
  input: Omit<PunchItem, 'status' | 'attempts'>,
): Promise<PunchItem> {
  const existing = await storage.get(input.client_key);
  if (existing) return existing;
  const item: PunchItem = { ...input, status: 'pending', attempts: 0 };
  await storage.upsert(item);
  return item;
}

/**
 * Resolve the server entry id a punch should target.
 *   null            → BLOCKED: the opening clock-in has not synced yet. Skip, do not fail.
 *   string          → send to this id.
 * A clock_in never needs resolution (it CREATES the entry) and returns ''.
 */
export function resolveTargetEntryId(item: PunchItem, all: PunchItem[]): string | null {
  if (item.kind === 'clock_in') return '';
  if (item.server_entry_id) return item.server_entry_id;      // already resolved
  if (!isLocalEntryId(item.local_entry_id)) return item.local_entry_id; // real server id already

  // Opened offline — find the sibling clock_in that owns this local id.
  const opener = all.find(
    (p) => p.kind === 'clock_in' && p.local_entry_id === item.local_entry_id,
  );
  if (!opener) return null;                 // opener missing entirely — cannot resolve yet
  return opener.server_entry_id ?? null;    // null = opener not synced ⇒ BLOCKED
}

export interface PunchDrainResult {
  synced: number;
  failed: number;
  blocked: number;   // waiting on an unsynced opening clock-in
  needsAttention: number; // terminal rejections still sitting in the queue
}

/**
 * Drain the punch queue SERIALLY in occurred_at order.
 *
 * ★ Serial, not batched, and ORDERED — because a clock-out depends on its clock-in having
 * synced first. Punch volume is a handful per day, so there is no reason to be clever here,
 * and being clever would risk sending a close before its open.
 *
 * ★ NO maxAttempts EXCLUSION. Unlike observations, a punch is never dropped for trying too
 * often. Terminal (4xx) rejections stop being retried but remain queued and counted in
 * needsAttention so the UI can surface them.
 */
export async function processPunchQueue(
  storage: PunchStorage,
  syncPunch: SyncPunchFn,
): Promise<PunchDrainResult> {
  const all = await storage.all();
  const pending = all
    .filter((p) => p.status !== 'done' && p.failure_kind !== 'terminal')
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));

  const result: PunchDrainResult = {
    synced: 0,
    failed: 0,
    blocked: 0,
    needsAttention: all.filter((p) => p.status === 'failed' && p.failure_kind === 'terminal').length,
  };

  // Working copy so a clock_in synced THIS pass immediately unblocks its clock_out sibling.
  const working = [...all];

  for (const item of pending) {
    const target = resolveTargetEntryId(item, working);
    if (target === null) {
      result.blocked++;   // opener not synced yet — no attempt burned, retry next pass
      continue;
    }

    await storage.upsert({ ...item, status: 'uploading' });
    try {
      const res = await syncPunch(item, target);
      const done: PunchItem = {
        ...item,
        status: 'done',
        last_error: undefined,
        failure_kind: undefined,
        // A clock_in's server id is the mapping every sibling clock_out resolves through.
        server_entry_id: res.serverEntryId ?? item.server_entry_id,
      };
      await storage.upsert(done);
      const i = working.findIndex((w) => w.client_key === item.client_key);
      if (i >= 0) working[i] = done;
      result.synced++;
    } catch (e) {
      const kind = classifyUploadError(e);
      const failed: PunchItem = {
        ...item,
        status: 'failed',
        attempts: item.attempts + 1,
        last_error: e instanceof Error ? e.message : String(e),
        failure_kind: kind,
      };
      await storage.upsert(failed);
      const i = working.findIndex((w) => w.client_key === item.client_key);
      if (i >= 0) working[i] = failed;
      if (kind === 'terminal') result.needsAttention++;
      result.failed++;
      // Keep going: a later punch may be independent of this one.
    }
  }
  return result;
}

/** Re-arm transiently-failed punches (reconnect / foreground). Terminal ones are left alone. */
export async function resetTransientPunchFailures(storage: PunchStorage): Promise<number> {
  const stuck = selectResettable(await storage.all()); // shared rule — see lib/syncQueue.ts
  for (const it of stuck) {
    await storage.upsert({ ...it, status: 'pending', attempts: 0, last_error: undefined });
  }
  return stuck.length;
}

/** Punches still awaiting the network (drives a "will sync" badge). */
export function pendingPunchCount(items: PunchItem[]): number {
  return items.filter((i) => i.status !== 'done').length;
}
