// Observation queue storage — expo-sqlite behind the ObservationStorage seam (B-4).
// Mirrors lib/captureStore.ts and reuses the SAME PRO database (hephos_pro.db); the
// observation queue is just a second table. Keeps lib/observationQueue.ts native-free.

import * as SQLite from 'expo-sqlite';
import type {
  FailureKind,
  ObservationItem,
  ObservationStatus,
  ObservationStorage,
} from './observationQueue';

const DB_NAME = 'hephos_pro.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS observation_queue (
           client_key   TEXT PRIMARY KEY NOT NULL,
           captured_at  TEXT NOT NULL,
           lat          REAL NOT NULL,
           lng          REAL NOT NULL,
           accuracy_m   REAL,
           payload      TEXT NOT NULL DEFAULT '{}',
           status       TEXT NOT NULL,
           attempts     INTEGER NOT NULL DEFAULT 0,
           last_error   TEXT,
           failure_kind TEXT
         );`,
      );
      // ★ Idempotent column add for devices created before failure_kind existed. CREATE TABLE
      // IF NOT EXISTS does NOT add columns to an existing table, so an installed app would keep
      // the old 9-column shape and every failure_kind write would fail. Guarded on table_info so
      // this is a no-op on both fresh installs and already-migrated devices.
      const cols = await db.getAllAsync<{ name: string }>(
        `PRAGMA table_info(observation_queue);`,
      );
      if (!cols.some((c) => c.name === 'failure_kind')) {
        await db.execAsync(`ALTER TABLE observation_queue ADD COLUMN failure_kind TEXT;`);
      }
      return db;
    })();
  }
  return dbPromise;
}

interface Row {
  client_key: string;
  captured_at: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  payload: string;
  status: string;
  attempts: number;
  last_error: string | null;
  failure_kind: string | null;
}

function fromRow(r: Row): ObservationItem {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(r.payload) as Record<string, unknown>;
  } catch {
    /* keep {} */
  }
  return {
    client_key: r.client_key,
    captured_at: r.captured_at,
    lat: r.lat,
    lng: r.lng,
    accuracy_m: r.accuracy_m,
    payload,
    status: r.status as ObservationStatus,
    attempts: r.attempts,
    last_error: r.last_error ?? undefined,
    failure_kind: (r.failure_kind as FailureKind | null) ?? undefined,
  };
}

export const observationStore: ObservationStorage = {
  async all(): Promise<ObservationItem[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<Row>('SELECT * FROM observation_queue ORDER BY captured_at');
    return rows.map(fromRow);
  },

  async get(clientKey: string): Promise<ObservationItem | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<Row>(
      'SELECT * FROM observation_queue WHERE client_key = ?',
      clientKey,
    );
    return row ? fromRow(row) : null;
  },

  async upsert(item: ObservationItem): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO observation_queue
         (client_key, captured_at, lat, lng, accuracy_m, payload, status, attempts, last_error, failure_kind)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_key) DO UPDATE SET
         captured_at = excluded.captured_at,
         lat = excluded.lat,
         lng = excluded.lng,
         accuracy_m = excluded.accuracy_m,
         payload = excluded.payload,
         status = excluded.status,
         attempts = excluded.attempts,
         last_error = excluded.last_error,
         failure_kind = excluded.failure_kind`,
      item.client_key,
      item.captured_at,
      item.lat,
      item.lng,
      item.accuracy_m ?? null,
      JSON.stringify(item.payload ?? {}),
      item.status,
      item.attempts,
      item.last_error ?? null,
      item.failure_kind ?? null,
    );
  },
};
