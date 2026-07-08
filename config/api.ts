// Single source of truth for backend base URL.
//
// Resolved at runtime from the expo app config `extra.apiBaseUrl`
// (Constants.expoConfig.extra), falling back to the tailnet/Tailscale address
// when the extra is absent. The configured value is set in app.json (default)
// and can be overridden per EAS build profile via env (see app.config.ts +
// eas.json) — e.g. the production profile points at the public tunnel URL.
// Every call site imports THIS constant unchanged.
import Constants from 'expo-constants';
import { resolveApiBaseUrl } from './apiBaseUrl';

export const API_BASE_URL = resolveApiBaseUrl(Constants.expoConfig?.extra);
