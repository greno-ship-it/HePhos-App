import * as SecureStore from 'expo-secure-store';

// Non-sensitive UI preference — SecureStore used for consistency (already a dep).
const LAST_SURFACE_KEY = 'hephos_last_surface';

export async function getLastSurface(): Promise<string | null> {
  return SecureStore.getItemAsync(LAST_SURFACE_KEY);
}

export async function setLastSurface(surface: string): Promise<void> {
  await SecureStore.setItemAsync(LAST_SURFACE_KEY, surface);
}

export async function clearLastSurface(): Promise<void> {
  await SecureStore.deleteItemAsync(LAST_SURFACE_KEY);
}
