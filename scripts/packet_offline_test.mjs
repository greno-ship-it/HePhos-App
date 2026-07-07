// Offline-render gate for lib/packet.ts (P1.1).
//
// Runs under plain node. lib/packet.ts is pure TS, so the gate first compiles it
// to JS (see run steps in BUILDLOG) and passes the built module path as argv[2]:
//
//   npx tsc lib/packet.ts --outDir <scratch> --target es2020 --module es2020 \
//       --moduleResolution node --strict --skipLibCheck
//   node scripts/packet_offline_test.mjs <scratch>/packet.js
//
// Asserts the two doctrine-critical behaviours with zero native deps:
//   1. loadPacket serves the cached packet when the network fetch throws (offline).
//   2. grantExpired() reports a past grant expired and a future grant live.

import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const builtPath = process.argv[2];
if (!builtPath) {
  console.error('usage: node packet_offline_test.mjs <path-to-built-packet.js>');
  process.exit(2);
}

const { loadPacket, grantExpired } = await import(pathToFileURL(builtPath).href);

// ── helpers ─────────────────────────────────────────────────────────────────────

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// A minimal offline-grant JWT (header.payload.sig) — signature is never checked.
function grantWithExp(expSeconds) {
  return [
    b64url({ alg: 'HS256', typ: 'JWT' }),
    b64url({ kind: 'offline_grant', sub: 'emp-1', exp: expSeconds }),
    'unsigned',
  ].join('.');
}

function makeMemStorage(prefill) {
  let stored = prefill ?? null;
  return {
    async getPacket() {
      return stored;
    },
    async setPacket(p) {
      stored = p;
    },
    _peek() {
      return stored;
    },
  };
}

const SAMPLE_PACKET = {
  generated_at: '2026-07-06T12:00:00Z',
  employee_id: 'emp-1',
  capabilities: { depths: {}, grants: [], settings: {} },
  schedule: { today: [], week: [] },
  jobs: [],
  offline_grant: grantWithExp(9999999999),
  offline_grant_expires_at: '2026-07-06T22:00:00Z',
};

let passed = 0;
const check = (label, fn) => {
  fn();
  passed++;
  console.log(`  ok  ${label}`);
};

// ── 1. loadPacket: OFFLINE (fetch throws) serves cache ───────────────────────────

const offlineResult = await loadPacket(
  async () => {
    throw new Error('Network request failed');
  },
  makeMemStorage(SAMPLE_PACKET),
);
check('offline fetch → returns cached packet', () => {
  assert.equal(offlineResult.source, 'cache');
  assert.ok(offlineResult.packet, 'packet should be non-null');
  assert.equal(offlineResult.packet.employee_id, 'emp-1');
  assert.match(offlineResult.error ?? '', /Network request failed/);
});

// ── 2. loadPacket: OFFLINE with empty cache → none ───────────────────────────────

const coldResult = await loadPacket(
  async () => {
    throw new Error('offline');
  },
  makeMemStorage(null),
);
check('offline fetch + empty cache → source none, null packet', () => {
  assert.equal(coldResult.source, 'none');
  assert.equal(coldResult.packet, null);
});

// ── 3. loadPacket: ONLINE stores fresh + returns network ─────────────────────────

const store = makeMemStorage(null);
const onlineResult = await loadPacket(async () => SAMPLE_PACKET, store);
check('online fetch → source network + writes through to cache', () => {
  assert.equal(onlineResult.source, 'network');
  assert.equal(onlineResult.packet.employee_id, 'emp-1');
  assert.ok(store._peek(), 'fresh packet should be persisted');
});

// ── 4. grantExpired ──────────────────────────────────────────────────────────────

const NOW = 1_800_000_000_000; // fixed ms for determinism
check('past grant → expired', () => {
  assert.equal(grantExpired(grantWithExp(NOW / 1000 - 3600), NOW), true);
});
check('future grant → live', () => {
  assert.equal(grantExpired(grantWithExp(NOW / 1000 + 3600), NOW), false);
});
check('null / malformed grant → expired (fail-closed)', () => {
  assert.equal(grantExpired(null, NOW), true);
  assert.equal(grantExpired(undefined, NOW), true);
  assert.equal(grantExpired('not-a-jwt', NOW), true);
  assert.equal(grantExpired('a.b.c', NOW), true);
});

console.log(`\nPACKET OFFLINE GATE: ${passed} checks passed.`);
