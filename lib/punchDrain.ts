// Punch drain entry point (PRESENCE-FIX-002) — the punch equivalent of
// locationTracking.resetAndDrainObservations(), with the same re-entrancy contract.
//
// Wired to the SAME triggers as the observation queue:
//   - reconnect        (lib/connectivity.ts, NetInfo offline→online edge)
//   - foreground       (App.tsx AppState 'active')
//   - after a new punch (PunchCard, immediately after enqueueing)

import {
  processPunchQueue,
  resetTransientPunchFailures,
  type PunchDrainResult,
} from './punchQueue';
import { punchStore } from './punchStore';
import { syncPunch } from './punchSync';

// Only ONE drain at a time. A request arriving mid-drain is coalesced and serviced by one
// more pass, so a reconnect landing during a drain is never dropped. Same contract as
// locationTracking.drainObservations() — punches are ordered and serial, so overlapping
// passes could otherwise try to send the same clock-in twice.
let draining = false;
let requestedAgain = false;
const MAX_CHAINED = 3;

export async function drainPunches(): Promise<PunchDrainResult | null> {
  if (draining) {
    requestedAgain = true;
    return null;
  }
  draining = true;
  let last: PunchDrainResult | null = null;
  try {
    let passes = 0;
    do {
      requestedAgain = false;
      last = await processPunchQueue(punchStore, syncPunch);
      passes++;
    } while (requestedAgain && passes < MAX_CHAINED);
  } catch {
    /* best-effort */
  } finally {
    draining = false;
  }
  return last;
}

/** Re-arm transiently-failed punches, then drain. The reconnect / foreground entry point. */
export async function resetAndDrainPunches(): Promise<void> {
  try {
    await resetTransientPunchFailures(punchStore);
  } catch {
    /* best-effort — a failed reset must never block the drain */
  }
  await drainPunches();
}
