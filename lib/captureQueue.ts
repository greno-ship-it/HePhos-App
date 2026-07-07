// Capture queue — PURE offline-capture core (P1.3).
//
// No expo/react-native imports: node-testable, and IS the offline-capture path the
// doctrine requires. Photos captured in the field are queued locally with a
// client-generated `client_key` (idempotency) and `captured_at`, then drained to the
// server when connectivity returns. A repeat `client_key` never duplicates — locally
// on enqueue, and (if the backend honors it) server-side on upload. Failures back off
// exponentially and retry up to a cap; nothing is lost while offline.
//
// The storage seam (expo-sqlite behind it in lib/captureStore.ts) and the upload driver
// (lib/proMedia.ts → /pro-media) are injected, so this module pulls in nothing native.

export type CaptureStatus = 'pending' | 'uploading' | 'done' | 'failed';

export interface CaptureItem {
  client_key: string;        // client-generated idempotency key (uuid)
  captured_at: string;       // ISO 8601, stamped at capture time
  project_id: string | null; // job this capture belongs to (null = unfiled)
  local_uri: string;         // on-device file uri
  content_type: string;      // e.g. 'image/jpeg'
  category: string;          // album bucket chosen at capture (e.g. 'progress', 'safety')
  // Optional subject to link the uploaded media to (e.g. a task's evidence).
  subject_type?: string;     // e.g. 'task'
  subject_id?: string;       // e.g. the project_tasks id
  status: CaptureStatus;
  attempts: number;
  last_error?: string;
  remote_media_id?: string;  // set once the server confirms the upload
}

export interface QueueStorage {
  all(): Promise<CaptureItem[]>;
  get(clientKey: string): Promise<CaptureItem | null>;
  upsert(item: CaptureItem): Promise<void>; // keyed by client_key
}

/** Result of an upload driver: the server's media id for the confirmed capture. */
export type UploadFn = (item: CaptureItem) => Promise<{ media_id: string }>;

export interface ProcessOptions {
  maxAttempts?: number; // default 5
}

export interface ProcessResult {
  uploaded: number;
  failed: number;
  skipped: number;
}

/** Exponential backoff (ms) for a given attempt count, capped. attempts=1 → base. */
export function nextBackoffMs(attempts: number, baseMs = 1000, capMs = 60_000): number {
  const n = Math.max(0, attempts - 1);
  return Math.min(capMs, baseMs * 2 ** n);
}

/** Items still needing the network (drives the pending badge). */
export function pendingCount(items: CaptureItem[]): number {
  return items.filter((i) => i.status === 'pending' || i.status === 'failed').length;
}

/**
 * Idempotent enqueue: a capture with an already-seen client_key returns the existing
 * item unchanged (no duplicate). Otherwise persists a fresh pending item.
 */
export async function enqueueCapture(
  storage: QueueStorage,
  input: {
    client_key: string;
    captured_at: string;
    project_id: string | null;
    local_uri: string;
    content_type: string;
    category: string;
    subject_type?: string;
    subject_id?: string;
  },
): Promise<CaptureItem> {
  const existing = await storage.get(input.client_key);
  if (existing) return existing;
  const item: CaptureItem = { ...input, status: 'pending', attempts: 0 };
  await storage.upsert(item);
  return item;
}

/**
 * Drain the queue with the injected upload driver.
 *   done          → skipped
 *   failed & at maxAttempts → skipped (giving up until a manual retry)
 *   otherwise     → mark uploading, upload; success → done (+ media id),
 *                   failure → failed, attempts++, last_error recorded.
 * The client_key travels with every attempt, so a retry of a capture the server already
 * stored is idempotent server-side (see lib/proMedia.ts).
 */
export async function processQueue(
  storage: QueueStorage,
  uploadFn: UploadFn,
  opts: ProcessOptions = {},
): Promise<ProcessResult> {
  const maxAttempts = opts.maxAttempts ?? 5;
  const items = await storage.all();
  let uploaded = 0;
  let failed = 0;
  let skipped = 0;

  for (const it of items) {
    if (it.status === 'done') {
      skipped++;
      continue;
    }
    if (it.status === 'failed' && it.attempts >= maxAttempts) {
      skipped++;
      continue;
    }

    const attempting: CaptureItem = { ...it, status: 'uploading' };
    await storage.upsert(attempting);
    try {
      const { media_id } = await uploadFn(attempting);
      await storage.upsert({
        ...attempting,
        status: 'done',
        remote_media_id: media_id,
        last_error: undefined,
      });
      uploaded++;
    } catch (e) {
      await storage.upsert({
        ...attempting,
        status: 'failed',
        attempts: it.attempts + 1,
        last_error: e instanceof Error ? e.message : String(e),
      });
      failed++;
    }
  }

  return { uploaded, failed, skipped };
}
