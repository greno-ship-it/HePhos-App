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
import * as TaskManager from 'expo-task-manager';

import { deleteSecure, readSecure, writeSecure } from './secureStoreAccess';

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
// Exported so lib/secureStoreMigration.ts re-writes exactly this key (no literal drift).
export const CLOCK_FLAG_KEY = 'clocked_in_flag_v1';

export type StartMode = 'background' | 'foreground-fallback' | 'off';

// ── persisted clock flag (the belt for the separate-context clock-gate) ──────────
// ★ Written under AFTER_FIRST_UNLOCK (secureStoreAccess.SECURE_OPTS) so the background task
// can still READ it on a locked phone. Existing WHEN_UNLOCKED items are re-written by
// lib/secureStoreMigration.ts — iOS fixes accessibility at write time, so the migration is
// what actually makes an already-installed app benefit from this.
async function setClockedInFlag(on: boolean): Promise<void> {
  try {
    if (on) await writeSecure(CLOCK_FLAG_KEY, '1');
    else await deleteSecure(CLOCK_FLAG_KEY);
  } catch {
    /* best-effort; the explicit stop + the server gate still hold the line */
  }
}

// ★★ THE ETHICS SEPARATION (PRESENCE-FIX-001) — the heart of this change.
// Build 8/9 collapsed THREE distinct states into one boolean, and then took the most
// destructive action on all of them:
//     "keychain unreadable"  ─┐
//                             ├─→ false ─→ tear the task down  ← THE BUG
//     "flag says clocked out"─┘
// Those are not the same fact. "I could not read the clock" is not "the worker is off the
// clock". Collapsing them meant a LOCKED PHONE looked identical to a CLOCK-OUT, so a locked
// screen permanently killed capture for a clocked-IN crew member.
//
// The three states are now explicit and handled differently at the call site:
//   'clocked_in'  → capture (the flag positively says we are on the clock)
//   'clocked_out' → TEAR DOWN + capture nothing (an explicit, trustworthy NO)
//   'unavailable' → capture nothing THIS CYCLE, but do NOT tear down (retry next cycle)
//
// ★ THE INVARIANT IS STRENGTHENED, NOT WEAKENED. 'unavailable' still captures NOTHING — it
// is strictly as private as before. The ONLY behavior change is that we no longer destroy the
// OS task on an inconclusive read. Capture still requires a POSITIVE 'clocked_in'; absence,
// error, and clock-out all yield zero observations.
export type ClockFlagState = 'clocked_in' | 'clocked_out' | 'unavailable';

async function readClockFlagTraced(traceId: number | null): Promise<ClockFlagState> {
  const r = await readSecure(CLOCK_FLAG_KEY);
  if (r.status === 'unavailable') {
    // Keychain could not be read (classically: device locked). INCONCLUSIVE — not a "no".
    await traceKeychainThrew(traceId, r.reason);
    return 'unavailable';
  }
  const on = r.value === '1';
  await traceKeychainOk(traceId, on);
  return on ? 'clocked_in' : 'clocked_out';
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
  // ★★ CLOCK-GATE self-check (belt) — THREE states, three different actions. See the
  // ETHICS SEPARATION note above readClockFlagTraced(). Capture requires a POSITIVE
  // 'clocked_in'; every other state captures NOTHING.
  const clock = await readClockFlagTraced(traceId);

  if (clock === 'clocked_out') {
    // An explicit, trustworthy NO. Clock-out must hard-stop capture at the source, so we
    // tear the OS task down exactly as before. This is the branch that keeps
    // "clocked-out = no capture, ever" absolute.
    await traceBranch(traceId, 'stopped_not_clocked_in');
    await stopBackgroundTracking().catch(() => {});
    return;
  }

  if (clock === 'unavailable') {
    // INCONCLUSIVE (locked keychain). Capture NOTHING this cycle — we will not record a
    // location we cannot prove we are entitled to record. But do NOT tear the task down:
    // an unreadable keychain is not consent withdrawal, and destroying the task here is
    // precisely what made screen-off tracking die. The task stays armed and re-checks on
    // the next fix; once the device is unlocked the read resolves and capture resumes.
    await traceBranch(traceId, 'skipped_clock_unreadable');
    return;
  }
  // clock === 'clocked_in' — positively on the clock. Proceed to capture.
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
