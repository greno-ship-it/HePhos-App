// Punch queue storage + the LOCAL SHIFT record (PRESENCE-FIX-002).
// expo-sqlite behind the PunchStorage seam, in the same hephos_pro.db as the other queues.
//
// ★ TWO things live here:
//   1. punch_queue  — durable clock-in/clock-out records awaiting sync.
//   2. local_shift  — the single-row, LOCALLY AUTHORITATIVE answer to "am I on the clock,
//      and which entry is open?". This is what lets PunchCard render a working CLOCK OUT
//      button with no network. Previously that question could only be answered by
//      GET /time-entries/active, so going offline made the switch un-operable.
//
// ★ Why sqlite and not SecureStore: expo-sqlite sets no NSFileProtection, so this is readable
// while the device is locked — same asymmetry lib/taskTrace.ts relies on. The clock FLAG
// stays in SecureStore (the background task's gate); this is the richer UI-facing record.

import * as SQLite from 'expo-sqlite';

import type { FailureKind, QueueStatus } from './syncQueue';
import type { PunchItem, PunchKind, PunchStorage } from './punchQueue';

const DB_NAME = 'hephos_pro.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS punch_queue (
           client_key      TEXT PRIMARY KEY NOT NULL,
           kind            TEXT NOT NULL,
           occurred_at     TEXT NOT NULL,
           local_entry_id  TEXT NOT NULL,
           server_entry_id TEXT,
           project_id      TEXT,
           tz              TEXT,
           lat             REAL,
           lng             REAL,
           status          TEXT NOT NULL,
           attempts        INTEGER NOT NULL DEFAULT 0,
           last_error      TEXT,
           failure_kind    TEXT
         );
         CREATE TABLE IF NOT EXISTS local_shift (
           id              INTEGER PRIMARY KEY CHECK (id = 1),
           local_entry_id  TEXT NOT NULL,
           server_entry_id TEXT,
           clock_in        TEXT NOT NULL,
           project_id      TEXT,
           pending         INTEGER NOT NULL DEFAULT 0
         );`,
      );
      return db;
    })();
  }
  return dbPromise;
}

interface Row {
  client_key: string;
  kind: string;
  occurred_at: string;
  local_entry_id: string;
  server_entry_id: string | null;
  project_id: string | null;
  tz: string | null;
  lat: number | null;
  lng: number | null;
  status: string;
  attempts: number;
  last_error: string | null;
  failure_kind: string | null;
}

function fromRow(r: Row): PunchItem {
  return {
    client_key: r.client_key,
    kind: r.kind as PunchKind,
    occurred_at: r.occurred_at,
    local_entry_id: r.local_entry_id,
    server_entry_id: r.server_entry_id ?? undefined,
    project_id: r.project_id,
    tz: r.tz,
    lat: r.lat,
    lng: r.lng,
    status: r.status as QueueStatus,
    attempts: r.attempts,
    last_error: r.last_error ?? undefined,
    failure_kind: (r.failure_kind as FailureKind | null) ?? undefined,
  };
}

export const punchStore: PunchStorage = {
  async all(): Promise<PunchItem[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<Row>('SELECT * FROM punch_queue ORDER BY occurred_at');
    return rows.map(fromRow);
  },

  async get(clientKey: string): Promise<PunchItem | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<Row>(
      'SELECT * FROM punch_queue WHERE client_key = ?',
      clientKey,
    );
    return row ? fromRow(row) : null;
  },

  async upsert(item: PunchItem): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO punch_queue
         (client_key, kind, occurred_at, local_entry_id, server_entry_id, project_id, tz,
          lat, lng, status, attempts, last_error, failure_kind)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_key) DO UPDATE SET
         kind = excluded.kind,
         occurred_at = excluded.occurred_at,
         local_entry_id = excluded.local_entry_id,
         server_entry_id = excluded.server_entry_id,
         project_id = excluded.project_id,
         tz = excluded.tz,
         lat = excluded.lat,
         lng = excluded.lng,
         status = excluded.status,
         attempts = excluded.attempts,
         last_error = excluded.last_error,
         failure_kind = excluded.failure_kind`,
      item.client_key,
      item.kind,
      item.occurred_at,
      item.local_entry_id,
      item.server_entry_id ?? null,
      item.project_id ?? null,
      item.tz ?? null,
      item.lat ?? null,
      item.lng ?? null,
      item.status,
      item.attempts,
      item.last_error ?? null,
      item.failure_kind ?? null,
    );
  },
};

// ── the local shift record ───────────────────────────────────────────────────
export interface LocalShift {
  local_entry_id: string;
  server_entry_id: string | null;
  clock_in: string;          // ISO
  project_id: string | null;
  pending: boolean;          // true while the opening clock-in has not synced
}

/** The open shift, or null if clocked out. Never throws. */
export async function getLocalShift(): Promise<LocalShift | null> {
  try {
    const db = await getDb();
    const r = await db.getFirstAsync<{
      local_entry_id: string; server_entry_id: string | null;
      clock_in: string; project_id: string | null; pending: number;
    }>('SELECT * FROM local_shift WHERE id = 1');
    if (!r) return null;
    return {
      local_entry_id: r.local_entry_id,
      server_entry_id: r.server_entry_id,
      clock_in: r.clock_in,
      project_id: r.project_id,
      pending: r.pending === 1,
    };
  } catch {
    return null;
  }
}

/** Open a shift locally. Called the instant CLOCK IN is pressed — before any network. */
export async function setLocalShift(shift: LocalShift): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO local_shift (id, local_entry_id, server_entry_id, clock_in, project_id, pending)
     VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       local_entry_id = excluded.local_entry_id,
       server_entry_id = excluded.server_entry_id,
       clock_in = excluded.clock_in,
       project_id = excluded.project_id,
       pending = excluded.pending`,
    shift.local_entry_id,
    shift.server_entry_id,
    shift.clock_in,
    shift.project_id,
    shift.pending ? 1 : 0,
  );
}

/** Attach the server's real entry id once the opening clock-in syncs. */
export async function attachServerEntryId(localEntryId: string, serverEntryId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE local_shift SET server_entry_id = ?, pending = 0 WHERE id = 1 AND local_entry_id = ?`,
    serverEntryId,
    localEntryId,
  );
}

/** Close the shift locally. Called the instant CLOCK OUT is pressed — before any network. */
export async function clearLocalShift(): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync('DELETE FROM local_shift WHERE id = 1');
  } catch {
    /* best-effort: the SecureStore clock flag + stopped task already ended tracking */
  }
}
