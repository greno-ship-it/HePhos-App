// Dynamic Expo config layered ON TOP of app.json.
//
// Expo loads app.json first and passes it in as `config`; we return it mostly
// verbatim, overriding ONLY extra.apiBaseUrl when a build-time env var is
// present. This lets each EAS build profile (eas.json -> build.<profile>.env)
// carry the right backend URL without editing app.json:
//   - development / preview : the tailnet URL (dev loop)
//   - production            : the public tunnel URL
//
// ENV VAR: APP_API_BASE_URL (chosen over an EXPO_PUBLIC_* name so it is read
// here at config-eval time and surfaced through `extra`, rather than inlined
// into the JS bundle). When it is absent (e.g. plain `expo start`), the
// app.json default (tailnet) is kept — so there is NO behavior change today.
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const envUrl = process.env.APP_API_BASE_URL;
  const apiBaseUrl =
    typeof envUrl === 'string' && envUrl.trim().length > 0
      ? envUrl.trim()
      : (config.extra?.apiBaseUrl as string | undefined);

  return {
    ...config,
    // name/slug are always present in app.json; satisfy the ExpoConfig type.
    name: config.name ?? 'hephos-app',
    slug: config.slug ?? 'hephos-app',
    extra: {
      ...config.extra,
      apiBaseUrl,
    },
  };
};
