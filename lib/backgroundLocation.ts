// BACKGROUND location capture (B-4 Slice 5 · PRESENCE-FOUND-002/005) — THE BLOCKER FIX.
// Foreground-only capture died the instant a phone locked; clocked-in crews went dark for
// hours. This registers an expo-task-manager task driven by Location.startLocationUpdatesAsync,
// so capture SURVIVES the app being backgrounded, locked, and even killed (the OS relaunches
// the JS just to hand us the location update).
//
// ★★ THE CLOCK-GATE (B4-1) IS ABSOLUTE and must not weaken. The task starts ONLY on clock-in
// and is stopped HARD on clock-out. Because the task runs in a SEPARATE JS context — and the OS
// can relaunch it after a kill/reboot — it cannot read React state. So a PERSISTED clocked-in
// flag is the belt: every invocation re-checks it and SELF-TERMINATES (captures nothing) if the
// user is not clocked in. Layers: (1) explicit stop on clock-out, (2) this per-invocation flag
// check, (3) app-load reconciliation (PunchCard stops capture whenever it resolves clocked-out),
// (4) the server's off-clock rejection. Belt, suspenders, and two spares.
//
// ★ ALWAYS-location is requested ONLY when the tenant policy allows it (region_monitoring +
// background_enabled). Under 'strict' — or on ANY policy-fetch failure (fail-safe) — we NEVER
// request always-location; the caller falls back to foreground-only capture.
//
// ★ ONE queue: the task enqueues into the SAME observationQueue/observationStore as foreground
// (via captureObservation) — no parallel path. Enqueue is a durable local sqlite write; the
// network drain is best-effort from here and, if it can't run in this context, the rows upload
// the next time the app foregrounds. No observation is ever lost.

import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';

import {
  captureObservation,
  drainObservations,
  mayRunBackground,
  startForegroundTracking,
  stopForegroundTracking,
  type Fix,
} from './locationTracking';
import { refreshPolicy, type AccuracyMode, type CapturePolicy } from './policy';
import { traceBranch, traceFire, traceKeychainOk, traceKeychainThrew } from './taskTrace';

export const BG_TASK = 'hephos-background-location';
const CLOCK_FLAG_KEY = 'clocked_in_flag_v1';

export type StartMode = 'background' | 'foreground-fallback' | 'off';

// ── persisted clock flag (the belt for the separate-context clock-gate) ──────────
async function setClockedInFlag(on: boolean): Promise<void> {
  try {
    if (on) await SecureStore.setItemAsync(CLOCK_FLAG_KEY, '1');
    else await SecureStore.deleteItemAsync(CLOCK_FLAG_KEY);
  } catch {
    /* best-effort; the explicit stop + the server gate still hold the line */
  }
}
// ★ BEHAVIOR-IDENTICAL to build 8's isClockedInFlag() — same read, same catch→false, same
// downstream self-stop. It ONLY additionally records what the keychain did into task_trace
// (INSTRUMENT-001). On a LOCKED phone the getItemAsync below throws (SecureStore default is
// WHEN_UNLOCKED) and we still return false, exactly as before. We are OBSERVING build 8's bug,
// NOT fixing it — do not add a keychainAccessible option here.
async function readClockFlagTraced(traceId: number | null): Promise<boolean> {
  try {
    const on = (await SecureStore.getItemAsync(CLOCK_FLAG_KEY)) === '1';
    await traceKeychainOk(traceId, on);
    return on;
  } catch (e) {
    await traceKeychainThrew(traceId, e instanceof Error ? e.message : String(e));
    return false; // fail-safe: unknown clock state ⇒ treat as NOT clocked in ⇒ capture nothing
  }
}

function toAccuracy(mode: AccuracyMode): Location.LocationAccuracy {
  return mode === 'high'
    ? Location.Accuracy.High
    : mode === 'low'
      ? Location.Accuracy.Low
      : Location.Accuracy.Balanced;
}

// ── the background task — registered at MODULE IMPORT (App.tsx imports this file) ─
// Registration must happen at top level so it exists when the OS relaunches us for a fix.
TaskManager.defineTask(BG_TASK, async ({ data, error }) => {
  // ── INSTRUMENT (build 9, INSTRUMENT-001) — the VERY FIRST statement: before the error guard,
  // before ANY SecureStore/keychain call, before any early return. sqlite is writable while the
  // device is LOCKED (no NSFileProtection); the keychain is not — so this breadcrumb exists even
  // for a locked wake that then dies at the first keychain touch below. Wrapped so a trace failure
  // can NEVER touch the capture path. This is the ONLY thing this build changes.
  const nLocations =
    (data as { locations?: Location.LocationObject[] } | undefined)?.locations?.length ?? null;
  let traceId: number | null = null;
  try {
    traceId = await traceFire(nLocations);
  } catch {
    /* a trace failure must never affect capture */
  }

  if (error) {
    await traceBranch(traceId, 'error: ' + ((error as { message?: string } | null)?.message ?? String(error)));
    return;
  }
  // ★ CLOCK-GATE self-check (belt): not clocked in ⇒ stop the task and capture NOTHING.
  // BUILD-8 BEHAVIOR UNCHANGED — readClockFlagTraced returns false on a keychain throw and the task
  // self-stops exactly as before; the read is only OBSERVED (keychain_ok / clocked_in recorded).
  if (!(await readClockFlagTraced(traceId))) {
    await traceBranch(traceId, 'stopped_not_clocked_in');
    await stopBackgroundTracking().catch(() => {});
    return;
  }
  const locs = (data as { locations?: Location.LocationObject[] } | undefined)?.locations ?? [];
  for (const pos of locs) {
    const fix: Fix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy_m: pos.coords.accuracy ?? null,
      captured_at: new Date(pos.timestamp).toISOString(), // the OS fix time = the true captured_at
    };
    // Same queue as foreground; durable local write even if the network is down here.
    await captureObservation(fix, { source: 'bg_task', speed: pos.coords.speed, heading: pos.coords.heading });
  }
  await traceBranch(traceId, 'captured_and_enqueued');
  // Best-effort upload from the background context (auth via secure-store token + refresh).
  // If it can't run here, the enqueued rows drain on the next foreground — nothing is lost.
  void drainObservations();
});

// ── start / stop the background task ─────────────────────────────────────────────
export async function startBackgroundTracking(): Promise<StartMode> {
  // POLICY GATE (fail-safe): only region_monitoring + background_enabled may request Always.
  let policy: CapturePolicy;
  try {
    policy = await refreshPolicy();
  } catch {
    return 'foreground-fallback'; // no policy ⇒ strict floor ⇒ never request always-location
  }
  if (!mayRunBackground(policy)) return 'foreground-fallback'; // strict / bg disabled ⇒ foreground

  // Foreground permission is the prerequisite; then upgrade to ALWAYS.
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'off';
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return 'foreground-fallback'; // user declined Always ⇒ foreground

  await setClockedInFlag(true); // flag set BEFORE the task can fire
  const already = await Location.hasStartedLocationUpdatesAsync(BG_TASK).catch(() => false);
  if (!already) {
    await Location.startLocationUpdatesAsync(BG_TASK, {
      accuracy: toAccuracy(policy.accuracy_mode),
      timeInterval: Math.max(1, policy.sampling_seconds) * 1000,
      distanceInterval: Math.max(0, policy.distance_interval_m),
      pausesUpdatesAutomatically: false, // iOS: don't let the OS pause a clocked-in stream
      showsBackgroundLocationIndicator: true, // iOS blue bar — honest, E-4 at OS level
      activityType: Location.ActivityType.Other,
      // Android: a persistent foreground-service notification. This is a FEATURE (E-4 enforced
      // by the OS), and required for reliable background location on Android.
      foregroundService: {
        notificationTitle: 'HePhos — tracking while on the clock',
        notificationBody: 'HePhos is recording your location because you are clocked in.',
        notificationColor: '#c9a063',
      },
    });
  }
  return 'background';
}

export async function stopBackgroundTracking(): Promise<void> {
  // ★ Clear the flag FIRST: any in-flight task invocation then reads "not clocked in" and
  // self-terminates, capturing nothing — even if stopLocationUpdatesAsync lags.
  await setClockedInFlag(false);
  try {
    if (await Location.hasStartedLocationUpdatesAsync(BG_TASK)) {
      await Location.stopLocationUpdatesAsync(BG_TASK);
    }
  } catch {
    /* best-effort; the flag is already cleared, so the task is already inert */
  }
}

// ── clock-gated capture orchestration (what PunchCard calls) ─────────────────────
// Background if the policy + permissions allow; otherwise foreground-only (never worse
// than before). Both paths feed the one shared queue.
export async function startClockGatedCapture(): Promise<StartMode> {
  const mode = await startBackgroundTracking();
  if (mode !== 'background') {
    await stopBackgroundTracking(); // clear any stale bg task/flag before falling back
    await startForegroundTracking();
  }
  return mode;
}

// ★ HARD stop — clears the flag, stops the background task, and stops any foreground fallback.
// Safe to call on clock-out, off-clock, unmount, and app-load reconciliation.
export async function stopClockGatedCapture(): Promise<void> {
  await stopBackgroundTracking();
  stopForegroundTracking();
}
