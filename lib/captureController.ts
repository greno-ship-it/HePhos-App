// Capture lifecycle CONTROLLER (B-4). The single owner of WHETHER background capture is
// running. Capture lifecycle is APP-LEVEL state driven by the clock — NOT a React component's
// effect. PunchCard (and any UI) REPORTS capture state through here; it must never OWN it.
//
// ★ This module is the fix for the unmount-teardown bug: navigating away from PunchCard used to
// run an effect cleanup that called stopClockGatedCapture() and killed the OS task. Nothing here
// stops capture on any React lifecycle event — only an explicit setClockState(false) does.
//
// ★ THE CLOCK-GATE (B4-1) IS UNCHANGED. Capture still runs ONLY while clocked in, stops HARD on
// clock-out (setClockState(false)), and reconciles a stale task on app load (PunchCard's load()
// resolving clocked-out calls setClockState(false), which clears the persisted flag + stops the
// task — exactly as the old effect's else-branch did). All four gate layers stay intact; this
// module only moves WHERE the start/stop decision lives, never WHETHER capture is gated.

import * as Location from 'expo-location';

import {
  BG_TASK,
  startClockGatedCapture,
  stopClockGatedCapture,
  type StartMode,
} from './backgroundLocation';
import { traceLifecycle } from './taskTrace';

// ── desired state + current mode — MODULE VARIABLES, never React state ───────────
// desiredClockedIn: null = never resolved yet (kept distinct from false, so the first
// clocked-out resolution on app load still runs the stop/reconcile path). Once set, it is the
// single source of truth for what capture SHOULD be doing across every screen and mount.
let desiredClockedIn: boolean | null = null;
let currentMode: StartMode | null = null;

// Serialize start/stop so a rapid in→out (or a concurrent ensureArmed) can never interleave and
// leave capture in the wrong state. Each op runs after the previous, success or failure, and its
// own errors are swallowed so the chain never wedges (best-effort, like the rest of B-4).
let opChain: Promise<void> = Promise.resolve();
function runExclusive(op: () => Promise<void>): Promise<void> {
  const run = () => op().catch(() => { /* best-effort; a failed op must not wedge the chain */ });
  opChain = opChain.then(run, run);
  return opChain;
}

// ── tiny listener registry (same shape as lib/authEvents.ts) ─────────────────────
type Listener = () => void;
let listeners: Listener[] = [];

export function subscribe(fn: Listener): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((l) => l !== fn);
  };
}

function notify(): void {
  for (const l of [...listeners]) {
    try {
      l();
    } catch {
      /* a listener throwing must not break the capture path */
    }
  }
}

function setMode(mode: StartMode | null): void {
  currentMode = mode;
  notify();
}

/** The current capture StartMode for UI to read (null = not running / not yet resolved). */
export function getCaptureMode(): StartMode | null {
  return currentMode;
}

/**
 * The ONLY entry point that starts or stops capture. Idempotent: a repeated call with the same
 * clock value does nothing (but is still traced, so the field log shows every caller — including
 * the no-ops that a naive component would have turned into a teardown). A change to clocked-in
 * starts clock-gated capture; a change to clocked-out stops it HARD (bg task + flag + fg).
 */
export async function setClockState(clockedIn: boolean, source: string): Promise<void> {
  if (desiredClockedIn === clockedIn) {
    void traceLifecycle('set_clock_noop', `${source} ${clockedIn ? 'in' : 'out'}`);
    return;
  }
  desiredClockedIn = clockedIn;
  void traceLifecycle('set_clock', `${source} ${clockedIn ? 'in' : 'out'}`);
  await runExclusive(async () => {
    if (clockedIn) {
      try {
        const mode = await startClockGatedCapture();
        setMode(mode);
      } catch {
        setMode('off'); // start threw unexpectedly — report honestly, don't pretend we're tracking
      }
    } else {
      await stopClockGatedCapture();
      setMode(null);
    }
  });
}

/**
 * Re-arm path (called from App.tsx on AppState 'active'). If we SHOULD be capturing but the OS
 * has dropped the background task (throttling, relaunch, foreground-service reap, etc.), start it
 * again. This heals an OS-suspended task without waiting for a clock punch. No-op when clocked
 * out — it never STARTS capture that the clock-gate hasn't already authorized.
 */
export async function ensureArmed(): Promise<void> {
  if (desiredClockedIn !== true) {
    void traceLifecycle('ensure_armed_skip', desiredClockedIn === false ? 'clocked_out' : 'unset');
    return;
  }
  await runExclusive(async () => {
    let started = false;
    try {
      started = await Location.hasStartedLocationUpdatesAsync(BG_TASK);
    } catch {
      started = false;
    }
    if (started) {
      void traceLifecycle('ensure_armed_ok', 'task_running');
      return;
    }
    void traceLifecycle('ensure_armed_rearm', 'task_not_running');
    try {
      const mode = await startClockGatedCapture();
      setMode(mode);
    } catch {
      setMode('off');
    }
  });
}
