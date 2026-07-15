// Batch upload driver — POST queued observations to /presence/observations (B-4).
// Injected as the UploadBatchFn into processObservationQueue(). Rides authedFetch
// (Arbor token + transparent refresh). Throws on network/non-2xx so the queue retries.

import * as Device from 'expo-device';

import { authedFetch } from './api';
import type { BatchResult, ObservationItem } from './observationQueue';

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

  const res = await authedFetch('/presence/observations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`observations ingest failed (${res.status})`);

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
