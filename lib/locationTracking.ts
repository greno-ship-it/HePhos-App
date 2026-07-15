// Location capture (B-4). FOREGROUND capture is the ONLY path enabled this build;
// background/region are permission-DECLARED (app.json) but intentionally not started
// here — a later slice lights them up via policy with NO new native build.
//
// CLOCK-GATED (B4-1): the caller only invokes capture/tracking while clocked in, and
// stops immediately on clock-out. The server also rejects off-clock observations.

import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';

import { enqueueObservation, processObservationQueue } from './observationQueue';
import { observationStore } from './observationStore';
import { uploadObservationBatch } from './observationUpload';

// Foreground cadence — sensible defaults; policy-tunable later (tracking_policy).
const FG_TIME_INTERVAL_MS = 30_000;
const FG_DISTANCE_M = 25;

export interface Fix {
  lat: number;
  lng: number;
  accuracy_m: number | null;
  captured_at: string; // ISO
}

export async function ensureForegroundPermission(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === 'granted';
}

/** One-shot fix (used at punch). Returns null if permission denied or the fix fails. */
export async function getOneShotFix(): Promise<Fix | null> {
  if (!(await ensureForegroundPermission())) return null;
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy_m: pos.coords.accuracy ?? null,
      captured_at: new Date(pos.timestamp).toISOString(),
    };
  } catch {
    return null;
  }
}

/** Best-effort queue drain. Safe to call often (on capture, reconnect, foreground). */
export async function drainObservations(): Promise<void> {
  try {
    await processObservationQueue(observationStore, uploadObservationBatch);
  } catch {
    /* best-effort */
  }
}

/** Enqueue one observation (clock-gating is the caller's job) + best-effort drain. */
export async function captureObservation(
  fix: Fix,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await enqueueObservation(observationStore, {
    client_key: Crypto.randomUUID(),
    captured_at: fix.captured_at,
    lat: fix.lat,
    lng: fix.lng,
    accuracy_m: fix.accuracy_m,
    payload: extra,
  });
  void drainObservations();
}

// ── FOREGROUND on-clock tracker (singleton) ──────────────────────────────────
let fgSub: Location.LocationSubscription | null = null;

/** Start foreground tracking. CLOCK-GATED: only call while clocked in. */
export async function startForegroundTracking(): Promise<boolean> {
  if (fgSub) return true;
  if (!(await ensureForegroundPermission())) return false;
  fgSub = await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: FG_TIME_INTERVAL_MS,
      distanceInterval: FG_DISTANCE_M,
    },
    (pos) => {
      void captureObservation(
        {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy ?? null,
          captured_at: new Date(pos.timestamp).toISOString(),
        },
        { source: 'fg_watch', speed: pos.coords.speed, heading: pos.coords.heading },
      );
    },
  );
  return true;
}

/** Stop foreground tracking (on clock-out / off-clock). */
export function stopForegroundTracking(): void {
  if (fgSub) {
    fgSub.remove();
    fgSub = null;
  }
}

export function isForegroundTracking(): boolean {
  return fgSub !== null;
}

// ── BACKGROUND / region — DECLARED, NOT ENABLED this build ────────────────────
// Permissions ship now (app.json: Always + UIBackgroundModes:location + Android bg
// perms/foreground service). A later slice registers an expo-task-manager task +
// Location.startLocationUpdatesAsync / startGeofencingAsync, gated by tracking_policy —
// no new native build required. Intentionally unimplemented here.
