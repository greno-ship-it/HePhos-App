// Per-profile resolution gate (tunnel go-public).
//
// Proves the FULL build-time chain per EAS profile, driving the REAL modules:
//   eas.json build.<profile>.env.APP_API_BASE_URL
//     -> app.config.ts (default export)   -> extra.apiBaseUrl
//     -> config/apiBaseUrl.ts resolveApiBaseUrl(extra) -> API_BASE_URL (runtime)
//
// Both TS modules are pure at runtime (app.config's only import is a type-only
// `import type` that tsc erases), so the gate compiles them to JS and passes the
// built paths as argv:
//   npx tsc app.config.ts config/apiBaseUrl.ts --outDir <scratch> \
//       --target es2020 --module es2020 --moduleResolution node --strict --skipLibCheck
//   node scripts/api_profile_resolution_test.mjs <scratch>/app.config.js <scratch>/config/apiBaseUrl.js
//
// Asserts: all profiles (development/preview/production) -> public https ; and that
// the production guard THROWS if a production build would resolve to non-https.

import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const appConfigPath = process.argv[2];
const apiBasePath = process.argv[3];
if (!appConfigPath || !apiBasePath) {
  console.error(
    'usage: node api_profile_resolution_test.mjs <app.config.js> <apiBaseUrl.js>',
  );
  process.exit(2);
}

const easPath = new URL('../eas.json', import.meta.url);
const eas = JSON.parse(readFileSync(easPath, 'utf8'));

const { default: makeConfig } = await import(pathToFileURL(appConfigPath).href);
const { resolveApiBaseUrl } = await import(pathToFileURL(apiBasePath).href);

const HTTP_URL = 'http://example.test:8080'; // a non-https URL the prod guard must reject
const PUBLIC = 'https://api.hephos.pro';

// What each profile MUST resolve to (the contract this gate locks in).
// All three profiles now target the public https tunnel.
const EXPECTED = {
  development: PUBLIC,
  preview: PUBLIC,
  production: PUBLIC,
};

let n = 0;
function ok(label) {
  n += 1;
  console.log(`  ok ${n} — ${label}`);
}

// Simulate what EAS does at build time: inject the profile's env + name, then
// evaluate app.config.ts exactly as Expo would (app.json is the `config` arg;
// its extra.apiBaseUrl default is the public https URL).
function resolveForProfile(profileName) {
  const prev = { url: process.env.APP_API_BASE_URL, prof: process.env.EAS_BUILD_PROFILE };
  const env = eas.build[profileName].env ?? {};
  if (env.APP_API_BASE_URL === undefined) delete process.env.APP_API_BASE_URL;
  else process.env.APP_API_BASE_URL = env.APP_API_BASE_URL;
  process.env.EAS_BUILD_PROFILE = profileName;
  try {
    const cfg = makeConfig({
      config: { name: 'hephos-app', slug: 'hephos-app', extra: { apiBaseUrl: PUBLIC } },
    });
    const extraUrl = cfg.extra.apiBaseUrl;
    // The runtime constant is resolveApiBaseUrl(extra) — assert the whole chain.
    return resolveApiBaseUrl(cfg.extra);
  } finally {
    if (prev.url === undefined) delete process.env.APP_API_BASE_URL;
    else process.env.APP_API_BASE_URL = prev.url;
    if (prev.prof === undefined) delete process.env.EAS_BUILD_PROFILE;
    else process.env.EAS_BUILD_PROFILE = prev.prof;
  }
}

console.log('Per-profile resolved API_BASE_URL:');
for (const profile of Object.keys(EXPECTED)) {
  const got = resolveForProfile(profile);
  console.log(`    ${profile.padEnd(12)} -> ${got}`);
  assert.equal(got, EXPECTED[profile], `${profile}: expected ${EXPECTED[profile]}, got ${got}`);
  ok(`${profile} resolves to ${EXPECTED[profile]}`);
}

// eas.json itself must carry the intended per-profile URLs (guards a bad edit).
assert.equal(eas.build.development.env.APP_API_BASE_URL, PUBLIC);
ok('eas.json development env = public https');
assert.equal(eas.build.preview.env.APP_API_BASE_URL, PUBLIC);
ok('eas.json preview env = public https');
assert.equal(eas.build.production.env.APP_API_BASE_URL, PUBLIC);
ok('eas.json production env = public https');

// Production guard: a production build that would resolve to a non-https URL
// MUST throw rather than ship an unreachable app.
const prevUrl = process.env.APP_API_BASE_URL;
const prevProf = process.env.EAS_BUILD_PROFILE;
process.env.EAS_BUILD_PROFILE = 'production';
process.env.APP_API_BASE_URL = HTTP_URL; // wrong for prod (http)
assert.throws(
  () => makeConfig({ config: { name: 'x', slug: 'y', extra: { apiBaseUrl: HTTP_URL } } }),
  /production build requires a public https/i,
  'production guard should throw on a non-https URL',
);
ok('production guard throws on non-https (tailnet) URL');
// And it does NOT throw for the real public URL.
process.env.APP_API_BASE_URL = PUBLIC;
assert.doesNotThrow(
  () => makeConfig({ config: { name: 'x', slug: 'y', extra: { apiBaseUrl: PUBLIC } } }),
);
ok('production guard passes for the public https URL');
if (prevUrl === undefined) delete process.env.APP_API_BASE_URL; else process.env.APP_API_BASE_URL = prevUrl;
if (prevProf === undefined) delete process.env.EAS_BUILD_PROFILE; else process.env.EAS_BUILD_PROFILE = prevProf;

console.log(`\nPASS — ${n}/${n} per-profile resolution + guard checks`);
