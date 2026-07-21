// Config gate for config/apiBaseUrl.ts (tunnel-ready configurable backend URL).
//
// Runs under plain node. config/apiBaseUrl.ts is pure TS (no expo import), so the
// gate compiles it to JS and passes the built module path as argv[2]:
//
//   npx tsc config/apiBaseUrl.ts --outDir <scratch> --target es2020 --module es2020 \
//       --moduleResolution node --strict --skipLibCheck
//   node scripts/api_base_url_test.mjs <scratch>/apiBaseUrl.js
//
// Proves the resolution doctrine with zero native deps:
//   - extra ABSENT (undefined / {} / null) -> tailnet default (no behavior change)
//   - extra PRESENT with a URL              -> that URL (build can swap it public)
//   - extra present but blank/non-string    -> tailnet default (fail-safe)

import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const builtPath = process.argv[2];
if (!builtPath) {
  console.error('usage: node api_base_url_test.mjs <path-to-built-apiBaseUrl.js>');
  process.exit(2);
}

const { resolveApiBaseUrl, DEFAULT_API_BASE_URL } = await import(
  pathToFileURL(builtPath).href
);

const DEFAULT_URL = 'https://api.hephos.pro';
let n = 0;
function check(label, got, want) {
  assert.equal(got, want, `${label}: expected ${want}, got ${got}`);
  n += 1;
  console.log(`  ok ${n} — ${label}`);
}

// The default IS the public https URL (guards the constant itself).
check('DEFAULT_API_BASE_URL is the public https default', DEFAULT_API_BASE_URL, DEFAULT_URL);

// extra ABSENT -> default (proves fallback with the extra absent)
check('undefined extra -> default', resolveApiBaseUrl(undefined), DEFAULT_URL);
check('null extra -> default', resolveApiBaseUrl(null), DEFAULT_URL);
check('empty extra {} -> default', resolveApiBaseUrl({}), DEFAULT_URL);
check('extra without apiBaseUrl -> default', resolveApiBaseUrl({ eas: { projectId: 'x' } }), DEFAULT_URL);

// extra PRESENT -> configured value (proves the swap path). Uses an arbitrary
// non-default http URL to prove the resolver returns whatever it is given,
// unchanged — scheme enforcement lives in app.config's production guard, not here.
const ARBITRARY = 'http://example.test:9000';
check(
  'extra.apiBaseUrl present (arbitrary) -> that value',
  resolveApiBaseUrl({ apiBaseUrl: ARBITRARY }),
  ARBITRARY,
);
check(
  'extra.apiBaseUrl present (public) -> that value',
  resolveApiBaseUrl({ apiBaseUrl: 'https://api.hephos.pro' }),
  'https://api.hephos.pro',
);
check(
  'extra.apiBaseUrl trims surrounding whitespace',
  resolveApiBaseUrl({ apiBaseUrl: '  https://api.hephos.pro  ' }),
  'https://api.hephos.pro',
);

// extra present but unusable -> default (fail-safe)
check('blank string -> default', resolveApiBaseUrl({ apiBaseUrl: '' }), DEFAULT_URL);
check('whitespace string -> default', resolveApiBaseUrl({ apiBaseUrl: '   ' }), DEFAULT_URL);
check('non-string -> default', resolveApiBaseUrl({ apiBaseUrl: 123 }), DEFAULT_URL);

console.log(`\nPASS — ${n}/${n} api base URL resolution checks`);
