// Update 86: quote rate limit, staff cannot mark Delivered, receipt area name, promo use given back on cancel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildReceipt } from '../api/_lib/receipt.js';
import { receiptModel } from '../src/utils/receipt.js';
import { LIMITS } from '../api/_lib/rateLimit.js';
import { canMarkDelivered } from '../src/utils/roles.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
async function load(entry, fakes) {
  const out = path.join(root, 'node_modules', `.u86-${process.pid}-${path.basename(entry)}.mjs`);
  await build({
    entryPoints: [path.join(root, entry)], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', packages: 'external',
    plugins: [{ name: 'fakes', setup(b) {
      fakes.forEach(([filter, code], i) => {
        b.onResolve({ filter }, () => ({ path: `f${i}`, namespace: `n${i}` }));
        b.onLoad({ filter: /.*/, namespace: `n${i}` }, () => ({ contents: code, loader: 'js' }));
      });
    } }],
  });
  const mod = await import(pathToFileURL(out).href);
  fs.rmSync(out, { force: true });
  return mod;
}

// 1. quote limit
const counters = new Map();
let reads = 0;
globalThis.__db = {
  collection: (c) => ({ doc: (id) => ({ id, path: `${c}/${id}`, get: async () => { reads += 1; return { exists: counters.has(id), data: () => counters.get(id) }; } }) }),
  runTransaction: async (fn) => fn({
    getAll: async (r) => [{ exists: counters.has(r.id), data: () => counters.get(r.id) }],
    set: (r, d) => counters.set(r.id, d), update: (r, d) => counters.set(r.id, { ...counters.get(r.id), ...d }),
  }),
};
const quote = (await load('api/quote.js', [
  [/_lib\/db\.js$/, 'export const getDb = () => globalThis.__db;'],
  [/_lib\/quote\.js$/, 'export const getQuote = async () => ({ total: 1 });'],
])).default;
const call = async (ip) => {
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await quote({ method: 'POST', headers: { 'x-real-ip': ip }, body: { tenantId: 'bynd', items: [{ productId: 'p', quantity: 1 }] } }, res);
  return res;
};
for (let i = 0; i < LIMITS.quoteIp.limit; i += 1) assert.equal((await call('1.1.1.1')).code, 200);
const over = await call('1.1.1.1');
assert.equal(over.code, 429); assert.equal(over.body.code, 'RATE_LIMITED');
const before = reads;
assert.equal((await call('1.1.1.1')).code, 429);
assert.equal(reads, before, 'a remembered address costs no database read');
assert.equal((await call('2.2.2.2')).code, 200);

// 2. staff and Delivered
assert.equal(canMarkDelivered('staff'), false);
assert.equal(canMarkDelivered('manager'), true);

// 3. area name on the receipt
const zone = { en: 'Greater Cairo', ar: 'القاهرة الكبرى' };
const receipt = buildReceipt({ shipping: { zoneName: zone }, shippingFee: 70, items: [] });
for (const language of ['en', 'ar']) {
  const rows = receiptModel(receipt, { language, t: (k) => k });
  assert.ok(rows.some((r) => r.label === `checkout.shipping (${zone[language]})`), language);
}
assert.ok(receiptModel({ ...receipt, zoneName: 'Cairo' }, { language: 'en', t: (k) => k }).some((r) => r.label === 'checkout.shipping (Cairo)'));

// 4. promo use
const svc = await load('src/firebase/orders.service.js', [
  [/^firebase\/firestore$/, `
    const s = () => globalThis.__store;
    const snap = (p) => ({ exists: () => s().has(p), data: () => structuredClone(s().get(p)) });
    export const doc = (a, col, id) => ({ path: col ? col + '/' + id : 'x/auto', id });
    export const collection = (_d, c) => c; export const where = (f, _o, v) => [f, v];
    export const query = (c, ...w) => ({ c, w });
    export const getDocs = async ({ c, w }) => ({ docs: [...s()].filter(([k, v]) => k.startsWith(c + '/') && w.every(([f, x]) => v[f] === x)).map(([k]) => ({ id: k.split('/')[1] })) });
    export const arrayUnion = (x) => x; export const serverTimestamp = () => 0; export const updateDoc = async () => {};
    export async function runTransaction(_d, fn) {
      let wrote = false; const writes = [];
      await fn({ get: async (r) => { if (wrote) throw new Error('read after write'); return snap(r.path); },
        update: (r, d) => { wrote = true; writes.push([r.path, d]); }, set: () => { wrote = true; } });
      writes.forEach(([p, d]) => s().set(p, { ...s().get(p), ...d }));
    }`],
  [/\/config$/, 'export const db = {};'],
]);
const order = (promo) => ({ tenantId: 'bynd', status: 'pending', items: [], promo });
globalThis.__store = new Map([
  ['promoCodes/bynd__TEN', { tenantId: 'bynd', code: 'TEN', usedCount: 3 }],
  ['orders/a', order({ code: 'TEN' })],
  ['orders/b', order(null)],
  ['orders/c', order({ code: 'GONE' })],
]);
await svc.cancelOrder('a', {});
assert.equal(globalThis.__store.get('promoCodes/bynd__TEN').usedCount, 2);
await assert.rejects(svc.cancelOrder('a', {}));
assert.equal(globalThis.__store.get('promoCodes/bynd__TEN').usedCount, 2, 'only once');
await svc.cancelOrder('b', {});
await svc.cancelOrder('c', {});
assert.equal(globalThis.__store.get('orders/c').status, 'cancelled', 'a deleted code does not block the cancel');
console.log('update86: all checks passed');
