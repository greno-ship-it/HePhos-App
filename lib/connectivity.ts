// Connectivity-driven queue drain (PRESENCE-FIX-001) — the actual offline fix.
//
// ★ WHAT WAS MISSING: lib/observationQueue.ts documents "drain-on-reconnect" as its doctrine,
// but nothing ever implemented it. The queue had exactly two drain triggers, BOTH of them
// side effects of a NEW CAPTURE (locationTracking.captureObservation and the background task
// body). Which means store-and-forward only ever forwarded while it was still storing: a crew
// member who lost signal in a basement, then clocked out before regaining it, had their points
// sit in sqlite indefinitely. There was no connectivity listener anywhere in the app —
// @react-native-community/netinfo was not even a dependency.
//
// ★ WHAT THIS ADDS: a real offline→online edge trigger. On the transition INTO connectivity we
// reset transiently-failed points and drain. We deliberately fire only on the EDGE, not on
// every NetInfo event, because NetInfo emits frequently (signal strength, interface changes)
// and a drain per event would hammer the queue.
//
// ★ Uses isInternetReachable when the platform reports it (null = "not yet determined", which
// we treat as unknown and ignore rather than guessing), falling back to isConnected.

import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

import { resetAndDrainObservations } from './locationTracking';
import { resetAndDrainPunches } from './punchDrain';

let unsubscribe: (() => void) | null = null;
// null = unknown (no usable reading yet). Kept distinct from false so the FIRST real reading
// does not look like an offline→online edge and trigger a spurious drain at launch.
let wasOnline: boolean | null = null;

/** Resolve a NetInfo state to online / offline / unknown. */
function readOnline(state: NetInfoState): boolean | null {
  if (state.isConnected === false) return false; // definitively down
  if (state.isInternetReachable === null || state.isInternetReachable === undefined) {
    // Reachability not yet determined — fall back to raw connectivity.
    return state.isConnected === true ? true : null;
  }
  return state.isInternetReachable === true;
}

/**
 * Start listening for connectivity changes. Idempotent — a second call is a no-op.
 * Returns a teardown function (used by tests; the app keeps this for its whole lifetime).
 */
export function startConnectivityDrain(): () => void {
  if (unsubscribe) return unsubscribe;

  unsubscribe = NetInfo.addEventListener((state) => {
    const online = readOnline(state);
    if (online === null) return; // unknown — do not guess, do not change wasOnline

    const cameOnline = wasOnline === false && online === true;
    wasOnline = online;

    if (cameOnline) {
      // ★ THE EDGE. Signal just came back — re-arm transient failures and flush.
      // Punches FIRST: they are the pay/consent record, and an observation's off-clock
      // rejection depends on the server knowing the shift boundaries.
      void resetAndDrainPunches();
      void resetAndDrainObservations();
    }
  });

  return unsubscribe;
}

/** Stop listening (teardown / tests). */
export function stopConnectivityDrain(): void {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
    wasOnline = null;
  }
}
