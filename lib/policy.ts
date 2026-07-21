// Per-tenant tracking policy (PRESENCE-FOUND-002). The server owns the dial
// (tracking_policy); the app FETCHES + CACHES + HONORS it here.
//
// ★ FAIL-SAFE, NOT FAIL-OPEN: if the fetch fails and there is no cache, we fall
// back to the MOST CONSERVATIVE behavior — strict sensing (never request/hold
// always-location), background OFF, sparse sampling. A failed fetch must NEVER
// yield MORE tracking than the policy allows.
//
// ★ The clock-gate is NOT policy: no value here can enable capture off-clock.
// This module only governs HOW we capture (sensing + cadence), never WHETHER.

import { authedFetch } from './api';
import { readSecure, writeSecure } from './secureStoreAccess';

export type SensingMode = 'strict' | 'region_monitoring';
export type AccuracyMode = 'high' | 'balanced' | 'low';

export interface CapturePolicy {
  sensing_mode: SensingMode;      // strict = never request always-location
  sampling_seconds: number;       // foreground timeInterval
  distance_interval_m: number;    // foreground distanceInterval
  accuracy_mode: AccuracyMode;    // → Location.Accuracy.*
  background_enabled: boolean;    // may the (future) background path run?
  automation_level: string;       // governs whether auto behaviors are OFFERED (none yet)
}

// The conservative fail-safe. Strictly LESS capable than the seeded beam-and-stone
// policy (30 s / 25 m / region_monitoring) — so falling back never escalates.
export const CONSERVATIVE_POLICY: CapturePolicy = {
  sensing_mode: 'strict',
  sampling_seconds: 60,
  distance_interval_m: 50,
  accuracy_mode: 'balanced',
  background_enabled: false,
  automation_level: 'manual_only',
};

// Exported so lib/secureStoreMigration.ts re-writes exactly this key (no literal drift).
export const CACHE_KEY = 'tracking_policy_cache_v1';

/** Coerce any raw object (server response OR cached blob — both flat) into a valid,
 *  conservative-by-default CapturePolicy. Unknown/absent fields fall to the safe side. */
function coerce(raw: unknown): CapturePolicy {
  const p = (raw ?? {}) as Record<string, unknown>;
  // ★ READ PATH (build 8): the /presence/policy endpoint nests the background flag under
  // `settings` (settings.background_enabled); the cached CapturePolicy blob carries it flat at
  // the top level. Read settings FIRST, then fall back to top-level, so BOTH shapes resolve.
  const settings =
    p.settings && typeof p.settings === 'object' ? (p.settings as Record<string, unknown>) : {};
  const num = (v: unknown, dflt: number, min: number): number =>
    typeof v === 'number' && isFinite(v) && v >= min ? v : dflt;
  return {
    // default STRICT unless the server explicitly says region_monitoring
    sensing_mode: p.sensing_mode === 'region_monitoring' ? 'region_monitoring' : 'strict',
    sampling_seconds: num(p.sampling_seconds, CONSERVATIVE_POLICY.sampling_seconds, 1),
    distance_interval_m: num(p.distance_interval_m, CONSERVATIVE_POLICY.distance_interval_m, 0),
    accuracy_mode:
      p.accuracy_mode === 'high' ? 'high' : p.accuracy_mode === 'low' ? 'low' : 'balanced',
    // default FALSE unless explicitly true — a missing flag (undefined in BOTH places) stays FALSE
    background_enabled: settings.background_enabled === true || p.background_enabled === true,
    automation_level:
      typeof p.automation_level === 'string' ? p.automation_level : CONSERVATIVE_POLICY.automation_level,
  };
}

// ★ Last-known-good policy for THIS PROCESS ONLY (never persisted, cleared on relaunch).
// Purpose: a re-arm on a locked phone used to fall all the way back to CONSERVATIVE_POLICY
// purely because the keychain read threw — which flipped mayRunBackground() to false and
// silently downgraded capture to the foreground-only path that iOS suspends on lock. That
// was a read failure masquerading as a policy decision.
//
// ★ THIS DOES NOT ESCALATE. It can only ever hold a policy the SERVER actually granted this
// session. It is never written to disk, so a cold start still begins at the conservative
// floor, and a genuinely ABSENT cache still yields CONSERVATIVE_POLICY.
let lastKnownGood: CapturePolicy | null = null;

/** Read the cached policy, or the conservative default if none/corrupt. Never throws. */
export async function getCachedPolicy(): Promise<CapturePolicy> {
  const r = await readSecure(CACHE_KEY);
  if (r.status === 'unavailable') {
    // Could not read the cache at all — inconclusive, NOT "no policy". Prefer this process's
    // last server-granted policy; fall to the conservative floor only if we never had one.
    return lastKnownGood ?? CONSERVATIVE_POLICY;
  }
  if (!r.value) return CONSERVATIVE_POLICY; // genuinely absent ⇒ conservative floor
  try {
    const policy = coerce(JSON.parse(r.value));
    lastKnownGood = policy;
    return policy;
  } catch {
    return CONSERVATIVE_POLICY; // corrupt blob ⇒ conservative floor
  }
}

/** Fetch the effective policy, cache it, and return it. On ANY failure, DO NOT
 *  escalate: return the cached policy if present, else the conservative default. */
export async function refreshPolicy(): Promise<CapturePolicy> {
  try {
    const res = await authedFetch('/presence/policy');
    if (!res.ok) throw new Error(`policy ${res.status}`);
    const policy = coerce(await res.json());
    lastKnownGood = policy;
    try {
      await writeSecure(CACHE_KEY, JSON.stringify(policy));
    } catch {
      /* cache write best-effort */
    }
    return policy;
  } catch {
    return getCachedPolicy();
  }
}
