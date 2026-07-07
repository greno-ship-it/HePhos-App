// Capture queue storage — expo-sqlite behind the QueueStorage seam (P1.3).
//
// The offline-capture doctrine: captures survive app restarts and no-network windows.
// This is the only native-SQLite touchpoint for the queue; lib/captureQueue.ts stays
// pure. Reuses the same DB file as the packet cache (one PRO database).

import * as SQLite from 'expo-sqlite';
import type { CaptureItem, CaptureStatus, QueueStorage } from './captureQueue';

const DB_NAME = 'hephos_pro.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS capture_queue (
           client_key      TEXT PRIMARY KEY NOT NULL,
           captured_at     TEXT NOT NULL,
           project_id      TEXT,
           local_uri       TEXT NOT NULL,
           content_type    TEXT NOT NULL,
           category        TEXT NOT NULL,
           subject_type    TEXT,
           subject_id      TEXT,
           status          TEXT NOT NULL,
           attempts        INTEGER NOT NULL DEFAULT 0,
           last_error      TEXT,
           remote_media_id TEXT
         );`,
      );
      // Guarded migration for installs created before the subject columns existed.
      for (const col of ['subject_type', 'subject_id']) {
        try {
          await db.execAsync(`ALTER TABLE capture_queue ADD COLUMN ${col} TEXT;`);
        } catch {
          /* column already exists */
        }
      }
      return db;
    })();
  }
  return dbPromise;
}

interface Row {
  client_key: string;
  captured_at: string;
  project_id: string | null;
  local_uri: string;
  content_type: string;
  category: string;
  subject_type: string | null;
  subject_id: string | null;
  status: string;
  attempts: number;
  last_error: string | null;
  remote_media_id: string | null;
}

function fromRow(r: Row): CaptureItem {
  return {
    client_key: r.client_key,
    captured_at: r.captured_at,
    project_id: r.project_id,
    local_uri: r.local_uri,
    content_type: r.content_type,
    category: r.category,
    subject_type: r.subject_type ?? undefined,
    subject_id: r.subject_id ?? undefined,
    status: r.status as CaptureStatus,
    attempts: r.attempts,
    last_error: r.last_error ?? undefined,
    remote_media_id: r.remote_media_id ?? undefined,
  };
}

export const captureStore: QueueStorage = {
  async all(): Promise<CaptureItem[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<Row>(
      'SELECT * FROM capture_queue ORDER BY captured_at',
    );
    return rows.map(fromRow);
  },

  async get(clientKey: string): Promise<CaptureItem | null> {
    const db = await getDb();
    const row = await db.getFirstAsync<Row>(
      'SELECT * FROM capture_queue WHERE client_key = ?',
      clientKey,
    );
    return row ? fromRow(row) : null;
  },

  async upsert(item: CaptureItem): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO capture_queue
         (client_key, captured_at, project_id, local_uri, content_type, category,
          subject_type, subject_id, status, attempts, last_error, remote_media_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_key) DO UPDATE SET
         captured_at = excluded.captured_at,
         project_id = excluded.project_id,
         local_uri = excluded.local_uri,
         content_type = excluded.content_type,
         category = excluded.category,
         subject_type = excluded.subject_type,
         subject_id = excluded.subject_id,
         status = excluded.status,
         attempts = excluded.attempts,
         last_error = excluded.last_error,
         remote_media_id = excluded.remote_media_id`,
      item.client_key,
      item.captured_at,
      item.project_id,
      item.local_uri,
      item.content_type,
      item.category,
      item.subject_type ?? null,
      item.subject_id ?? null,
      item.status,
      item.attempts,
      item.last_error ?? null,
      item.remote_media_id ?? null,
    );
  },
};
