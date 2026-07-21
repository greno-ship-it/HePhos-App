// Batch upload driver — POST queued observations to /presence/observations (B-4).
// Injected as the UploadBatchFn into processObservationQueue(). Rides authedFetch
// (Arbor token + transparent refresh). Throws on network/non-2xx so the queue retries.

import * as Device from 'expo-device';

import { authedFetch } from './api';
import type { BatchResult, ObservationItem } from './observationQueue';
// Shared taxonomy — see lib/syncQueue.ts. The punch queue uses the same mapping.
import { kindForStatus, UploadError } from './syncQueue';

// A best-effort device label for location_source.external_ref. Not a stable unique
// id (privacy); a null ref still auto-provisions one phone_gps source per employee.
function deviceRef(): string | null {
  return Device.deviceName ?? Device.modelName ?? null;
}

export async function uploadObservationBatch(items: ObservationItem[]): Promise<BatchResult> {
  const body = {
    device_ref: deviceRef(),
    observations: items.map((i) => ({
      idempotency_key: i.client_key,
      lat: i.lat,
      lng: i.lng,
      accuracy_m: i.accuracy_m,
      captured_at: i.captured_at,
      payload: i.payload,
    })),
  };

  let res: Response;
  try {
    res = await authedFetch('/presence/observations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    // ★ Everything that prevents us REACHING the server is transient — network down, a locked
    // keychain (TokenUnavailableError), or a lapsed session (AuthError). None of these say
    // anything about the validity of the observations, so the batch stays retryable and
    // resetTransientFailures() can re-arm it once we are back online and unlocked.
    throw new UploadError(
      `observations ingest unreachable: ${e instanceof Error ? e.message : String(e)}`,
      'transient',
    );
  }
  if (!res.ok) {
    throw new UploadError(
      `observations ingest failed (${res.status})`,
      kindForStatus(res.status),
      res.status,
    );
  }

  const json = (await res.json()) as {
    inserted?: string[];
    duplicates?: string[];
    rejected_off_clock?: string[];
  };
  return {
    inserted: json.inserted ?? [],
    duplicates: json.duplicates ?? [],
    rejected_off_clock: json.rejected_off_clock ?? [],
  };
}
