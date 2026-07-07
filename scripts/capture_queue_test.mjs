// Offline-capture gate for lib/captureQueue.ts (P1.3). Runs under plain node against
// the tsc-compiled module (path passed as argv[2]):
//
//   npx tsc lib/captureQueue.ts --outDir <scratch> --target es2020 --module es2020 \
//       --moduleResolution node --strict --skipLibCheck
//   node scripts/capture_queue_test.mjs <scratch>/captureQueue.js
//
// Proves the doctrine: idempotent enqueue by client_key; offline→online drain with no
// duplication or loss; backoff monotonic; pending badge counts what still needs network.

import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const builtPath = process.argv[2];
if (!builtPath) {
  console.error('usage: node capture_queue_test.mjs <path-to-built-captureQueue.js>');
  process.exit(2);
}

const { enqueueCapture, processQueue, nextBackoffMs, pendingCount } =
  await import(pathToFileURL(builtPath).href);

function memStore() {
  const map = new Map();
  return {
    async all() {
      return [...map.values()];
    },
    async get(k) {
      return map.get(k) ?? null;
    },
    async upsert(item) {
      map.set(item.client_key, { ...item });
    },
    _map: map,
  };
}

const base = {
  captured_at: '2026-07-07T12:00:00Z',
  project_id: 'proj-1',
  local_uri: 'file:///tmp/a.jpg',
  content_type: 'image/jpeg',
  category: 'In-Progress',
};

let passed = 0;
const ok = (label, cond) => {
  assert.ok(cond, `FAIL: ${label}`);
  passed++;
  console.log(`  ok  ${label}`);
};

// ── 1. Idempotent enqueue ────────────────────────────────────────────────────────
const s1 = memStore();
await enqueueCapture(s1, { client_key: 'k1', ...base });
await enqueueCapture(s1, { client_key: 'k1', ...base }); // repeat — must not duplicate
await enqueueCapture(s1, { client_key: 'k2', ...base, local_uri: 'file:///tmp/b.jpg' });
ok('enqueue dedupes by client_key (2 unique items)', (await s1.all()).length === 2);
ok('enqueued items start pending', (await s1.all()).every((i) => i.status === 'pending'));

// ── 2. Offline drain → all fail, attempts increment ──────────────────────────────
let online = false;
const uploadFn = async (item) => {
  if (!online) throw new Error('Network request failed');
  return { media_id: `srv-${item.client_key}` };
};

const r1 = await processQueue(s1, uploadFn);
ok('offline drain uploads nothing', r1.uploaded === 0 && r1.failed === 2);
ok('offline drain marks failed, attempts=1',
   (await s1.all()).every((i) => i.status === 'failed' && i.attempts === 1));
ok('pendingCount counts failed items', pendingCount(await s1.all()) === 2);

// ── 3. Back online → drain succeeds, no duplication, media ids set ────────────────
online = true;
const r2 = await processQueue(s1, uploadFn);
ok('online drain uploads the 2 queued', r2.uploaded === 2 && r2.failed === 0);
ok('all done with server media ids',
   (await s1.all()).every((i) => i.status === 'done' && i.remote_media_id?.startsWith('srv-')));
ok('pendingCount now 0', pendingCount(await s1.all()) === 0);

// ── 4. Re-drain is a no-op (done items skipped, idempotent) ───────────────────────
const r3 = await processQueue(s1, uploadFn);
ok('re-drain skips done items', r3.uploaded === 0 && r3.failed === 0 && r3.skipped === 2);

// ── 5. maxAttempts gives up (skips) ───────────────────────────────────────────────
const s2 = memStore();
await enqueueCapture(s2, { client_key: 'x', ...base });
online = false;
for (let i = 0; i < 3; i++) await processQueue(s2, uploadFn, { maxAttempts: 3 });
const x = await s2.get('x');
ok('attempts capped at maxAttempts', x.attempts === 3);
const rCap = await processQueue(s2, uploadFn, { maxAttempts: 3 });
ok('past maxAttempts → skipped, not retried', rCap.failed === 0 && rCap.skipped === 1);

// ── 6. Backoff monotonic + capped ────────────────────────────────────────────────
ok('backoff grows then caps',
   nextBackoffMs(1) === 1000 && nextBackoffMs(2) === 2000 &&
   nextBackoffMs(3) === 4000 && nextBackoffMs(100) === 60_000);

console.log(`\nCAPTURE QUEUE GATE: ${passed} checks passed.`);
