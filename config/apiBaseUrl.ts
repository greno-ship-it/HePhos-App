// Pure resolver for the backend base URL — NO native/expo imports so it is
// node-testable (see scripts/api_base_url_test.mjs). config/api.ts feeds it the
// expo `extra` object at runtime; call sites keep importing API_BASE_URL from
// config/api.ts unchanged.

// Tailnet (off-LAN Tailscale) default — used whenever no configured value is
// present. Flip the CONFIGURED value (app.json extra / EAS env), never this
// fallback, so the app always has a working default even if config is missing.
export const DEFAULT_API_BASE_URL = 'http://100.68.6.37:8080';

// Given the resolved expo `extra` (Constants.expoConfig?.extra), return the
// configured apiBaseUrl when it is a non-blank string, else the tailnet default.
export function resolveApiBaseUrl(
  extra?: { apiBaseUrl?: unknown } | null,
): string {
  const value = extra?.apiBaseUrl;
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return DEFAULT_API_BASE_URL;
}
