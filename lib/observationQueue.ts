// Observation queue — PURE offline core for GPS location observations (B-4).
//
// Mirrors lib/captureQueue.ts (the proven offline-capture doctrine): a client-
// generated `client_key` (idempotency → the server's location_observation
// idempotency_key), exponential backoff, drain-on-reconnect. Storage (expo-sqlite,
// lib/observationStore.ts) and the BATCH upload driver (lib/observationUpload.ts)
// are injected, so this module has NO native imports and is node-testable.
//
// Clock-gating (B4-1) is enforced by the CALLER — nothing is enqueued while the
// user is clocked out. The server also rejects off-clock observations as a backstop.

// ★ Failure taxonomy, backoff and the reset RULE now live in lib/syncQueue.ts so the punch
// queue shares them rather than duplicating (no-duplication doctrine). Re-exported here so
// every existing import site keeps working unchanged.
import {
  classifyUploadError,
  selectResettable,
  type FailureKind,
  type QueueStatus,
} from './syncQueue';

export { classifyUploadError, nextBackoffMs, UploadError } from './syncQueue';
export type { FailureKind } from './syncQueue';

/** Server's per-key dispositions (inserted / duplicates / rejected_off_clock) are a separate,
 *  already-terminal path: those items are marked 'done' and never retried at all.
 *  rejected_off_clock in particular is the server enforcing the clock-gate — it stays dead. */
export type ObservationStatus = QueueStatus;

export interface ObservationItem {
  client_key: string;              // uuid → server idempotency_key
  captured_at: string;             // ISO 8601, device clock at capture
  lat: number;
  lng: number;
  accuracy_m: number | null;
  payload: Record<string, unknown>; // speed/heading/battery/source/etc
  status: ObservationStatus;
  attempts: number;
  last_error?: string;
  failure_kind?: FailureKind;      // set whenever status === 'failed'
}

export interface ObservationStorage {
  all(): Promise<ObservationItem[]>;
  get(clientKey: string): Promise<ObservationItem | null>;
  upsert(item: ObservationItem): Promise<void>; // keyed by client_key
}

/** The server's per-key disposition for a batch. All three lists are TERMINAL (no retry). */
export interface BatchResult {
  inserted: string[];
  duplicates: string[];
  rejected_off_clock: string[];
}

/** Batch upload driver: POST the pending items, return the server disposition.
 *  MUST throw on network/non-2xx so the queue retries with backoff. */
export type UploadBatchFn = (items: ObservationItem[]) => Promise<BatchResult>;

export interface ProcessOptions { maxAttempts?: number }
export interface ProcessResult { uploaded: number; failed: number; skipped: number }

/** Items still needing the network (drives a pending badge). */
export function pendingCount(items: ObservationItem[]): number {
  return items.filter((i) => i.status === 'pending' || i.status === 'failed').length;
}

/** Idempotent enqueue: a repeat client_key returns the existing item unchanged. */
export async function enqueueObservation(
  storage: ObservationStorage,
  input: {
    client_key: string;
    captured_at: string;
    lat: number;
    lng: number;
    accuracy_m: number | null;
    payload: Record<string, unknown>;
  },
): Promise<ObservationItem> {
  const existing = await storage.get(input.client_key);
  if (existing) return existing;
  const item: ObservationItem = { ...input, status: 'pending', attempts: 0 };
  await storage.upsert(item);
  return item;
}

/**
 * Drain the queue as a BATCH. Collect drainable items → POST once → mark each terminal
 * (inserted/duplicate/rejected_off_clock → done) or, on network/server failure, mark the
 * whole batch failed + attempts++ (retried later with backoff). The client_key travels
 * with every attempt, so a re-drain of already-stored observations is idempotent.
 */
export async function processObservationQueue(
  storage: ObservationStorage,
  uploadBatch: UploadBatchFn,
  opts: ProcessOptions = {},
): Promise<ProcessResult> {
  const maxAttempts = opts.maxAttempts ?? 5;
  const items = await storage.all();
  const drainable = items.filter(
    (i) => i.status !== 'done' && !(i.status === 'failed' && i.attempts >= maxAttempts),
  );
  if (drainable.length === 0) return { uploaded: 0, failed: 0, skipped: items.length };

  for (const it of drainable) await storage.upsert({ ...it, status: 'uploading' });

  try {
    const res = await uploadBatch(drainable);
    const rejected = new Set(res.rejected_off_clock);
    const terminal = new Set([...res.inserted, ...res.duplicates, ...res.rejected_off_clock]);
    let uploaded = 0;
    let failed = 0;
    for (const it of drainable) {
      if (terminal.has(it.client_key)) {
        await storage.upsert({
          ...it,
          status: 'done',
          last_error: rejected.has(it.client_key) ? 'rejected_off_clock' : undefined,
        });
        uploaded++;
      } else {
        // Not acknowledged by the server (shouldn't happen) — ambiguous, so retryable.
        await storage.upsert({
          ...it,
          status: 'failed',
          attempts: it.attempts + 1,
          last_error: 'not acknowledged',
          failure_kind: 'transient',
        });
        failed++;
      }
    }
    return { uploaded, failed, skipped: items.length - drainable.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const kind = classifyUploadError(e);
    for (const it of drainable) {
      await storage.upsert({
        ...it,
        status: 'failed',
        attempts: it.attempts + 1,
        last_error: msg,
        failure_kind: kind,
      });
    }
    return { uploaded: 0, failed: drainable.length, skipped: items.length - drainable.length };
  }
}

/**
 * Make TRANSIENTLY-failed observations drainable again (PRESENCE-FIX-001).
 *
 * ★ THE STRANDING BUG THIS FIXES: processObservationQueue() excludes items with
 * `attempts >= maxAttempts` from `drainable`, and nothing ever reset `attempts`. So a phone
 * that spent a shift out of signal — or, before this fix, could not read its auth token off a
 * locked keychain — burned all 5 attempts and those points became PERMANENTLY undrainable.
 * They sat in sqlite forever, looking stored, never uploading.
 *
 * ★ WHAT IT WILL NOT RESURRECT:
 *   - items the server terminally rejected (they are status 'done', not 'failed')
 *   - items whose failure_kind is 'terminal' (the server said no with a 4xx)
 * Only delivery failures are reset. We never argue with the server's disposition.
 *
 * Call on reconnect / on a successful auth. Returns how many were re-armed.
 */
export async function resetTransientFailures(storage: ObservationStorage): Promise<number> {
  const stuck = selectResettable(await storage.all()); // shared rule — see lib/syncQueue.ts
  for (const it of stuck) {
    await storage.upsert({ ...it, status: 'pending', attempts: 0, last_error: undefined });
  }
  return stuck.length;
}
