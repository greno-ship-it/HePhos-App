// Work Packet cache — expo-sqlite behind the PacketStorage seam (P1.1).
//
// The offline doctrine: the packet + grant are cached so the floor can read its
// day forever, even with no network. This module is the ONLY place native SQLite
// is touched; lib/packet.ts stays pure and consumes the PacketStorage interface.
//
// Storage model: a single `cache(key TEXT PRIMARY KEY, value TEXT)` table holding
// the packet JSON under one key. Simple, upsert-on-write, survives app restarts.

import * as SQLite from 'expo-sqlite';
import type { PacketStorage, WorkPacket } from './packet';

const DB_NAME = 'hephos_pro.db';
const PACKET_KEY = 'work_packet';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(
        'CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);',
      );
      return db;
    })();
  }
  return dbPromise;
}

async function readKey(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM cache WHERE key = ?',
    key,
  );
  return row?.value ?? null;
}

async function writeKey(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO cache (key, value) VALUES (?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

/** The expo-sqlite-backed PacketStorage passed into loadPacket() on device. */
export const packetStorage: PacketStorage = {
  async getPacket(): Promise<WorkPacket | null> {
    const raw = await readKey(PACKET_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as WorkPacket;
    } catch {
      // Corrupt cache row — treat as empty rather than crashing the render.
      return null;
    }
  },
  async setPacket(packet: WorkPacket): Promise<void> {
    await writeKey(PACKET_KEY, JSON.stringify(packet));
  },
};

/** Convenience: the cached offline grant (embedded in the packet), or null. */
export async function getCachedGrant(): Promise<string | null> {
  const packet = await packetStorage.getPacket();
  return packet?.offline_grant ?? null;
}
