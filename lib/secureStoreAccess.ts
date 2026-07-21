// Shared SecureStore access policy (PRESENCE-FIX-001).
//
// ★ THE BUG THIS EXISTS TO KILL: expo-secure-store defaults to kSecAttrAccessibleWhenUnlocked,
// so EVERY keychain read fails while the phone is locked. Three separate systems read the
// keychain on the background-capture path (clock flag, auth tokens, policy cache), and each
// one silently mistook "I couldn't read it" for "the answer is no". That conflation is what
// killed screen-off tracking.
//
// ★ TWO THINGS THIS MODULE ENFORCES:
//   1. ONE accessibility class for every load-bearing key: AFTER_FIRST_UNLOCK. The keychain
//      item stays readable once the user has unlocked the device at least once since boot —
//      which is exactly the window a clocked-in crew member is in.
//   2. "unavailable" is NOT "absent". readSecure() returns a DISCRIMINATED result so callers
//      must decide explicitly. A locked read is a RETRYABLE condition, never a negative answer.
//      Nothing here throws — the caller owns the policy decision.
//
// ★ AFTER_FIRST_UNLOCK vs ALWAYS: we deliberately do NOT use ALWAYS (deprecated, and readable
// before first unlock). AFTER_FIRST_UNLOCK still requires the user to have unlocked once since
// boot, so a cold-booted stolen phone yields nothing.

import * as SecureStore from 'expo-secure-store';

/** The ONE accessibility class for every load-bearing key. Applies to WRITES; iOS fixes
 *  accessibility at write time, which is why lib/secureStoreMigration.ts exists. */
export const SECURE_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

/** A read either resolved (value may legitimately be null = absent) or could not be
 *  performed at all (locked keychain / native failure). These are NOT the same thing. */
export type SecureRead =
  | { status: 'ok'; value: string | null }
  | { status: 'unavailable'; reason: string };

/** Read a key without ever throwing. `unavailable` means "ask again later", NOT "no". */
export async function readSecure(key: string): Promise<SecureRead> {
  try {
    return { status: 'ok', value: await SecureStore.getItemAsync(key, SECURE_OPTS) };
  } catch (e) {
    return { status: 'unavailable', reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Write a key under the shared accessibility class. Throws only on a genuine native failure. */
export async function writeSecure(key: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(key, value, SECURE_OPTS);
}

/** Delete a key. Best-effort: a missing key is not an error. */
export async function deleteSecure(key: string): Promise<void> {
  await SecureStore.deleteItemAsync(key, SECURE_OPTS);
}
