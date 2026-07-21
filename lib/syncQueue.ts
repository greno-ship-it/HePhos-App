// Shared offline-sync primitives (PRESENCE-FIX-002).
//
// Extracted from lib/observationQueue.ts so the observation queue and the PUNCH queue share
// ONE failure taxonomy and ONE backoff, rather than growing two drifting copies. Pure: no
// native imports, node-testable.
//
// ★ The taxonomy is the important part. Every offline queue in this app must distinguish:
//     "we could not deliver it"  (transient — the record is valid, keep trying)
//     "the server rejected it"   (terminal  — retrying is arguing with the server)
// Collapsing those two is how records get silently destroyed.

export type QueueStatus = 'pending' | 'uploading' | 'done' | 'failed';

/**
 *  'transient' — network down, keychain locked, session lapsed, 5xx, timeout, no ack.
 *                The record is still VALID; we simply could not deliver it. Resettable.
 *  'terminal'  — the server explicitly rejected it (4xx). Retrying cannot help. NEVER reset.
 */
export type FailureKind = 'transient' | 'terminal';

/** Thrown by an upload driver so a queue can classify without sniffing message strings. */
export class UploadError extends Error {
  readonly kind: FailureKind;
  readonly status?: number;
  constructor(message: string, kind: FailureKind, status?: number) {
    super(message);
    this.name = 'UploadError';
    this.kind = kind;
    this.status = status;
  }
}

/** Classify anything an upload driver threw. Defaults to 'transient' — the SAFE direction:
 *  a misclassified transient is retried (harmless), a misclassified terminal is data loss. */
export function classifyUploadError(e: unknown): FailureKind {
  return e instanceof UploadError ? e.kind : 'transient';
}

/**
 * Map an HTTP status to a failure kind. Shared by every upload driver.
 *  - 5xx / 408 / 429 / 401 → transient (server unwell, throttling, or a lapsed session:
 *    all delivery problems, none of them a judgement on the payload)
 *  - other 4xx             → terminal
 */
export function kindForStatus(status: number): FailureKind {
  if (status >= 500 || status === 408 || status === 429 || status === 401) return 'transient';
  if (status >= 400) return 'terminal';
  return 'transient';
}

/** Exponential backoff (ms) for a given attempt count, capped. */
export function nextBackoffMs(attempts: number, baseMs = 1000, capMs = 60_000): number {
  const n = Math.max(0, attempts - 1);
  return Math.min(capMs, baseMs * 2 ** n);
}

/** The minimum shape a queued record must have for the shared reset to work. */
export interface RetryableRecord {
  status: QueueStatus;
  attempts: number;
  failure_kind?: FailureKind;
}

/**
 * Select the records a reconnect should re-arm: transiently-failed ones only.
 * Terminal rejections are never resurrected — we do not argue with the server.
 *
 * Pure selector so both queues share the RULE while each owns its own persistence.
 */
export function selectResettable<T extends RetryableRecord>(items: T[]): T[] {
  return items.filter(
    (i) => i.status === 'failed' && i.failure_kind !== 'terminal' && i.attempts > 0,
  );
}
