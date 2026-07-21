import { API_BASE_URL } from '../config/api';
import { emitAuthFailure } from './authEvents';
import { deviceTimeZone } from './deviceTz';
import { singleFlight } from './singleFlight';
import {
  clearArborTokens,
  isTokenNearExpiry,
  loadArborAccessToken,
  loadArborRefreshToken,
  saveArborTokens,
  TokenUnavailableError,
} from './token';

export class AuthError extends Error {
  constructor(message = 'Authentication required') {
    super(message);
    this.name = 'AuthError';
  }
}

// Calls Arbor refresh endpoint, stores whatever comes back, returns new access token.
// On any failure: clears tokens and throws AuthError (fail-closed).
async function doRefresh(): Promise<string> {
  const refreshToken = await loadArborRefreshToken();
  if (!refreshToken) {
    await clearArborTokens();
    emitAuthFailure(); // unrecoverable — route to login
    throw new AuthError('No refresh token stored');
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/arbor/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    // Network failure during refresh — do NOT clear tokens (may be offline).
    // Throw so the caller can decide; authedFetch clears on its path.
    throw new AuthError('Network error during token refresh');
  }

  if (!res.ok) {
    await clearArborTokens();
    emitAuthFailure(); // refresh token revoked/rejected — route to login
    throw new AuthError('Refresh token rejected by Arbor');
  }

  const body = (await res.json()) as Record<string, unknown>;
  const newAccess  = body.access_token  as string;
  // Arbor may rotate the refresh token — store whatever it returned.
  const newRefresh = (body.refresh_token as string | undefined) ?? refreshToken;
  await saveArborTokens(newAccess, newRefresh);
  return newAccess;
}

// Single-flight wrapper: simultaneous callers (proactive near-expiry + reactive 401
// across concurrent requests) share ONE refresh round-trip and all receive the same
// rotated token — so no caller ever replays a burned token under
// Arbor REFRESH_ROTATION=strict. Mirrors the web client's refreshArborToken.
export const attemptRefresh: () => Promise<string> = singleFlight(doRefresh);

async function fetchWithToken(
  token: string,
  path: string,
  options: RequestInit,
): Promise<Response> {
  return fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(options.headers as Record<string, string> | undefined),
      Authorization: `Bearer ${token}`,
    },
  });
}

/**
 * Authenticated fetch with transparent Arbor token refresh.
 *
 * Flow:
 *   1. Load stored access token. No token → AuthError.
 *   2. Token near expiry → proactive refresh before making the call.
 *   3. Make request. Not 401 → return response.
 *   4. Got 401 → attempt refresh once, retry the original call.
 *   5. Retry also 401, or refresh fails → clear tokens, throw AuthError (fail-closed).
 *
 * Never appends a trailing slash (a 307 redirect would drop the Authorization header).
 */
export async function authedFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  let token = await loadArborAccessToken();
  if (!token) throw new AuthError('No access token stored');

  // Proactive refresh when near expiry
  if (isTokenNearExpiry(token)) {
    try {
      token = await attemptRefresh();
    } catch (e) {
      if (e instanceof AuthError && e.message.startsWith('Network error')) {
        // Offline but token not yet truly expired — allow the call through;
        // the server will 401 if the token is actually bad.
      } else {
        throw e;
      }
    }
  }

  const res = await fetchWithToken(token, path, options);
  if (res.status !== 401) return res;

  // 401 — attempt one refresh + retry
  let refreshedToken: string;
  try {
    refreshedToken = await attemptRefresh();
  } catch (e) {
    // ★ A locked keychain is NOT an expired session. Let TokenUnavailableError through
    // untouched so the caller (the observation queue) defers and retries, instead of
    // mislabelling it "session expired" and burning the batch.
    if (e instanceof TokenUnavailableError) throw e;
    // attemptRefresh already cleared tokens on non-network failures
    throw new AuthError('Session expired — please sign in again');
  }

  const retried = await fetchWithToken(refreshedToken, path, options);
  if (retried.status === 401) {
    await clearArborTokens();
    emitAuthFailure(); // still rejected after a fresh token — route to login
    throw new AuthError('Token rejected after refresh');
  }
  return retried;
}

// ── Work Packet ─────────────────────────────────────────────────────────────
// Fetch the caller's Work Packet (schedule + jobs + capabilities + offline grant).
// Passed as the fetchFn to loadPacket(); a thrown error (network down / auth) is
// what triggers the cache fallback. Re-imported type kept local to avoid coupling
// api.ts to the packet module's other exports.
export async function fetchPacket(): Promise<import('./packet').WorkPacket> {
  // Send the device timezone so the server computes "today"/the week window in the
  // caller's LOCAL day (falls back to the company default when omitted).
  const tz = deviceTimeZone();
  const path = tz ? `/sync/packet?tz=${encodeURIComponent(tz)}` : '/sync/packet';
  const res = await authedFetch(path);
  if (!res.ok) {
    throw new Error(`/sync/packet returned ${res.status}`);
  }
  return (await res.json()) as import('./packet').WorkPacket;
}
