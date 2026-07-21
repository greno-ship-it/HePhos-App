// Punch sync driver (PRESENCE-FIX-002) — delivers queued punches to the server.
//
// ★ IDEMPOTENCY. Every punch carries a client-generated `client_key` and its true
// `occurred_at` (the device clock at the press, NOT the sync time). Both are sent in the body.
//
//   ⚠️ SERVER CONTRACT REQUIRED — see the note at the bottom of this file. Client-side we
//   guarantee a punch is sent at most once per success (status flips to 'done' and it is
//   never re-sent). The remaining exposure is a crash between the server committing and us
//   recording success, which only server-side `client_key` dedup can close.
//
// ★ ORDERING. processPunchQueue() drives us serially in occurred_at order and hands us the
// resolved entry id, so a clock-out is never sent before its clock-in has synced.

import { authedFetch } from './api';
import type { PunchItem, PunchSyncResult } from './punchQueue';
import { kindForStatus, UploadError } from './syncQueue';
import { attachServerEntryId } from './punchStore';

/** Deliver one punch. Throws UploadError on failure so the queue classifies + retries. */
export async function syncPunch(
  item: PunchItem,
  resolvedEntryId: string | null,
): Promise<PunchSyncResult> {
  const path =
    item.kind === 'clock_in'
      ? '/time-entries/clock-in'
      : `/time-entries/${resolvedEntryId}/clock-out`;

  const body: Record<string, unknown> = {
    // Idempotency + true punch time. A punch synced hours later must still record the
    // moment the button was pressed, not the moment the network returned.
    client_key: item.client_key,
    occurred_at: item.occurred_at,
  };
  if (item.kind === 'clock_in') {
    if (item.project_id) body.project_id = item.project_id;
    if (item.tz) body.tz = item.tz;
    if (item.lat != null && item.lng != null) {
      body.gps_clock_in_lat = item.lat;
      body.gps_clock_in_lng = item.lng;
    }
  } else if (item.lat != null && item.lng != null) {
    body.gps_clock_out_lat = item.lat;
    body.gps_clock_out_lng = item.lng;
  }

  let res: Response;
  try {
    res = await authedFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    // Unreachable: offline, locked keychain, lapsed session. All transient — never a
    // judgement on the punch itself, so it stays queued and retryable.
    throw new UploadError(
      `punch unreachable: ${e instanceof Error ? e.message : String(e)}`,
      'transient',
    );
  }

  if (!res.ok) {
    throw new UploadError(`punch ${item.kind} failed (${res.status})`, kindForStatus(res.status), res.status);
  }

  if (item.kind !== 'clock_in') return {};

  // A clock_in returns the entry the server created. That id is the mapping every sibling
  // clock_out resolves through — persist it onto the queue row AND the local shift record so
  // the UI stops showing "pending sync".
  const entry = (await res.json().catch(() => ({}))) as { id?: string };
  if (!entry.id) {
    // 2xx with no id: we cannot map a future clock-out to anything. Transient so we retry
    // rather than stranding the shift with an unresolvable close.
    throw new UploadError('clock-in returned no entry id', 'transient');
  }
  await attachServerEntryId(item.local_entry_id, entry.id).catch(() => {});
  return { serverEntryId: entry.id };
}

// ─────────────────────────────────────────────────────────────────────────────
// ⚠️ SERVER-SIDE WORK REQUIRED for this to be fully correct (tracked separately):
//
//   1. Accept and honour `occurred_at` on both punch endpoints. Without it, a punch made
//      offline at 07:00 and synced at 16:00 records 16:00 — wrong pay.
//   2. Accept `client_key` and dedup on it. Without it, a crash between the server
//      committing and the client recording success would double-record on retry.
//
// Both fields are sent now and are harmless if the server ignores unknown keys, so this
// client is forward-compatible. Until the server honours them, offline punches sync with
// SYNC-TIME timestamps and are not server-deduped.
// ─────────────────────────────────────────────────────────────────────────────
