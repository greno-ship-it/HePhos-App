import * as SecureStore from 'expo-secure-store';

const ACCESS_KEY  = 'arbor_access_token';
const REFRESH_KEY = 'arbor_refresh_token';

export async function saveArborTokens(access: string, refresh: string): Promise<void> {
  await SecureStore.setItemAsync(ACCESS_KEY, access);
  await SecureStore.setItemAsync(REFRESH_KEY, refresh);
}

export async function loadArborAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_KEY);
}

export async function loadArborRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

export async function clearArborTokens(): Promise<void> {
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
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
