import { deleteSecure, readSecure, writeSecure } from './secureStoreAccess';

export const ACCESS_KEY  = 'arbor_access_token';
export const REFRESH_KEY = 'arbor_refresh_token';

/**
 * ★ The keychain could not be read (classically: device locked). This is NOT an auth failure.
 * It is a TRANSIENT, RETRYABLE condition and must never clear tokens, never emit an auth
 * failure, and never bounce the user to login. The upload path catches it and DEFERS the
 * batch (points stay queued and retryable) instead of burning an attempt as a hard failure.
 *
 * Deliberately NOT a subclass of AuthError — code that catches AuthError to mean "the session
 * is bad" must not swallow this.
 */
export class TokenUnavailableError extends Error {
  constructor(reason: string) {
    super(`Token store unavailable: ${reason}`);
    this.name = 'TokenUnavailableError';
  }
}

// Written under AFTER_FIRST_UNLOCK so the background upload path can authenticate on a
// locked phone. Pre-existing WHEN_UNLOCKED items are re-written by lib/secureStoreMigration.ts.
export async function saveArborTokens(access: string, refresh: string): Promise<void> {
  await writeSecure(ACCESS_KEY, access);
  await writeSecure(REFRESH_KEY, refresh);
}

/** Returns the token, or null if genuinely ABSENT.
 *  Throws TokenUnavailableError if the store could not be read at all — callers MUST treat
 *  that as "try again later", never as "not authenticated". */
export async function loadArborAccessToken(): Promise<string | null> {
  const r = await readSecure(ACCESS_KEY);
  if (r.status === 'unavailable') throw new TokenUnavailableError(r.reason);
  return r.value;
}

/** Same contract as loadArborAccessToken(). */
export async function loadArborRefreshToken(): Promise<string | null> {
  const r = await readSecure(REFRESH_KEY);
  if (r.status === 'unavailable') throw new TokenUnavailableError(r.reason);
  return r.value;
}

export async function clearArborTokens(): Promise<void> {
  await deleteSecure(ACCESS_KEY);
  await deleteSecure(REFRESH_KEY);
}

export interface ArborClaims {
  iss: string;
  sub: string;
  party_type: string;
  display_name: string;
  products: string[];
  iat: number;
  exp: number;
}

export function decodeArborToken(token: string): ArborClaims {
  const seg = token.split('.')[1];
  const b64 = seg
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(seg.length / 4) * 4, '=');
  const p = JSON.parse(atob(b64)) as Record<string, unknown>;
  return {
    iss:          String(p.iss          ?? ''),
    sub:          String(p.sub          ?? ''),
    party_type:   String(p.party_type   ?? ''),
    display_name: String(p.display_name ?? ''),
    products:     Array.isArray(p.products) ? (p.products as unknown[]).map(String) : [],
    iat:          Number(p.iat          ?? 0),
    exp:          Number(p.exp          ?? 0),
  };
}

export function isTokenExpired(token: string): boolean {
  try {
    const { exp } = decodeArborToken(token);
    return Date.now() / 1000 >= exp;
  } catch {
    return true;
  }
}

// Treat as expired when within 60 s of actual expiry so we refresh proactively.
export function isTokenNearExpiry(token: string): boolean {
  try {
    const { exp } = decodeArborToken(token);
    return Date.now() / 1000 >= exp - 60;
  } catch {
    return true;
  }
}
