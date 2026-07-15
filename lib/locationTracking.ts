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
import { refreshPolicy, type AccuracyMode, type CapturePolicy } from './policy';

/** accuracy_mode dial → expo Location.Accuracy. Conservative default = Balanced. */
function toAccuracy(mode: AccuracyMode): Location.Accuracy {
  switch (mode) {
    case 'high':
      return Location.Accuracy.High;
    case 'low':
      return Location.Accuracy.Low;
    default:
      return Location.Accuracy.Balanced;
  }
}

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

/** Start foreground tracking. CLOCK-GATED: only call while clocked in.
 *  HONORS tracking_policy (sampling/distance/accuracy). Fetches the effective
 *  policy first; on failure refreshPolicy() returns the conservative fail-safe,
 *  so we never capture MORE than the policy allows. ★ Never requests always-
 *  location — foreground only — regardless of sensing_mode. */
export async function startForegroundTracking(): Promise<boolean> {
  if (fgSub) return true;
  if (!(await ensureForegroundPermission())) return false;
  const policy: CapturePolicy = await refreshPolicy();
  fgSub = await Location.watchPositionAsync(
    {
      accuracy: toAccuracy(policy.accuracy_mode),
      timeInterval: Math.max(1, policy.sampling_seconds) * 1000,
      distanceInterval: Math.max(0, policy.distance_interval_m),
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
//
// ★ POLICY GATE for that future path (the flag is wired now, the path is not):
//   const p = await refreshPolicy();
//   const mayBackground = p.background_enabled && p.sensing_mode === 'region_monitoring';
// Only when mayBackground may we request always-location / register the bg task.
// Under sensing_mode === 'strict' the app must NEVER request or hold always-location.
// On a policy-fetch failure the conservative fail-safe (background_enabled:false,
// sensing_mode:'strict') keeps this path OFF — fail-safe, never fail-open.
//
// ★ CLOCK-GATE is an INVARIANT, not policy: capture only runs while clocked in
// (the caller starts/stops this by clock state), enforced again server-side. No
// policy value can turn that off. Policy governs HOW we capture, never WHETHER.

/** True only if policy permits the (future) background path. Wired now for the
 *  next slice; foreground capture never consults it. Always false under strict. */
export function mayRunBackground(policy: CapturePolicy): boolean {
  return policy.background_enabled === true && policy.sensing_mode === 'region_monitoring';
}
