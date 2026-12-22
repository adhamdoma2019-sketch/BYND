// Update 74: unknown text page = the shared not-found page; a home order number on each product; reset of the order counter.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { featuredProducts, byHomeOrder, homeOrderOf } from '../src/utils/productList.js';
import { counterStatus, resetCounter, cleanStartNumber } from '../api/_lib/orderCounter.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));
const fails = async (fn, code) => { try { await fn(); } catch (e) { assert.equal(e.code, code, `expected ${code}, got ${e.code}`); return e; } assert.fail('expected ' + code); };

// 1. unknown text page
const policy = read('src/pages/storefront/PolicyPage.jsx');
assert.match(policy, /import NotFoundPage from '\.\/NotFoundPage'/);
assert.match(policy, /if \(!body\) return <NotFoundPage \/>;/);
assert.ok(!policy.includes("t('storefront.pageNotFound')"), 'the old one-line message is gone from the text page');
ok('an unknown or unwritten text page shows the same "Page not found" page as any other unknown address');

// 2. home order number
const P = (id, extra = {}) => ({ id, name: { en: id }, price: 100, stock: 5, isActive: true, ...extra });
const sold = (id, extra = {}) => P(id, { stock: 0, ...extra });
assert.equal(homeOrderOf({ homeOrder: 3 }), 3); assert.equal(homeOrderOf({ homeOrder: '2' }), 2);
for (const bad of [0, -1, 1.5, 1000, 'x', null, undefined]) assert.equal(homeOrderOf({ homeOrder: bad }), 0);
const ids = (l) => l.map((p) => p.id).join(',');
// no numbers anywhere = exactly as before
assert.equal(ids(featuredProducts([P('a'), P('b'), P('c')], 3)), 'a,b,c');
// featured first, numbers decide inside each group, unnumbered follow in the list order, sold-out last
const list = [P('a'), P('b', { homeOrder: 2 }), P('c', { featured: true, homeOrder: 5 }), P('d', { homeOrder: 1 }), P('e', { featured: true }), P('f', { featured: true, homeOrder: 2 }), sold('g', { homeOrder: 1 }), P('h')];
assert.equal(ids(featuredProducts(list, 20)), 'f,c,e,d,b,a,h,g');
assert.equal(ids(featuredProducts(list, 3)), 'f,c,e');
assert.equal(ids(byHomeOrder([P('x'), P('y', { homeOrder: 9 }), P('z', { homeOrder: 4 })])), 'z,y,x');
ok('home order: featured first, then the rest; numbered ones by number, the others in list order; sold-out last; no numbers = as before');

const form = read('src/utils/productForm.js');
assert.match(form, /homeOrder: \(\(\) => \{/);
const pg = read('src/pages/admin/Products.jsx');
assert.match(pg, /data-home-order\b/); assert.match(pg, /data-home-order-badge/); assert.match(pg, /homeOrder: p\.homeOrder > 0/);
for (const k of ['homeOrderLabel', 'homeOrderHelp', 'homeOrderBadge', 'featuredBadge']) { assert.ok(en.products[k], 'en ' + k); assert.ok(ar.products[k], 'ar ' + k); }
ok('the product form has the number box next to the Featured tick, the products list shows it, English and Arabic texts exist');

// 3. order counter (pretend database)
const world = (counter, orders, extra = {}) => {
  const store = new Map(Object.entries({ 'tenants/bynd': { slug: 'bynd', orderPrefix: 'BYNDMOVE' }, ...extra }));
  if (counter !== undefined) store.set('counters/bynd', { current: counter });
  orders.forEach((o, i) => store.set('orders/o' + i, { tenantId: 'bynd', orderNumber: o }));
  store.set('orders/other', { tenantId: 'other', orderNumber: 5000 });
  let auto = 0;
  const snap = (path) => ({ exists: store.has(path), data: () => structuredClone(store.get(path)) });
  const ref = (cc, id) => ({ path: `${cc}/${id}`, get: async () => snap(`${cc}/${id}`),
    collection: (sub) => ({ add: async (d) => { store.set(`${cc}/${id}/${sub}/a${++auto}`, d); } }) });
  return { store, collection: (cc) => ({ doc: (id) => ref(cc, id),
      where: (f, op, v) => ({ select: () => ({ get: async () => { const docs = [...store].filter(([k, d]) => k.startsWith(cc + '/') && !k.slice(cc.length + 1).includes('/') && d[f] === v).map(([, d]) => ({ data: () => d })); return { docs, size: docs.length }; } }) }) }),
    async runTransaction(fn) { const w = []; const tx = { getAll: async (...r) => r.map((x) => snap(x.path)), set: (r, d, o) => w.push([r, d, o]) }; const out = await fn(tx); for (const [r, d, o] of w) store.set(r.path, o?.merge ? { ...(store.get(r.path) || {}), ...d } : d); return out; } };
};
const owner = { uid: 'o1', email: 'o@x.com', name: 'Adham', tenantId: 'bynd', role: 'owner' };

let db = world(1003, [1001, 1002, 1003]);
let st = await counterStatus(db, 'bynd');
assert.deepEqual([st.next, st.highest, st.orders, st.prefix, st.nextLabel], [1004, 1003, 3, 'BYNDMOVE', 'BYNDMOVE-1004']);
db = world(undefined, []); st = await counterStatus(db, 'bynd');
assert.deepEqual([st.next, st.highest, st.orders], [1001, 0, 0]);
ok('status: next number 1004 after 1001-1003; a shop with no counter yet starts at 1001; other shops\' orders are not counted');

db = world(1003, [1001, 1002, 1003]);
const e1 = await fails(() => resetCounter({ db, actor: owner, start: 1 }), 'NUMBER_IN_USE');
assert.equal(e1.meta.highest, 1003); assert.equal(db.store.get('counters/bynd').current, 1003, 'nothing changed');
await fails(() => resetCounter({ db, actor: owner, start: 1003 }), 'NUMBER_IN_USE');
ok('refused while orders with that number or a higher one still exist (the counter is not touched)');

db = world(1003, []); // the test orders are deleted
const r = await resetCounter({ db, actor: owner, start: 1 });
assert.equal(db.store.get('counters/bynd').current, 0); assert.equal(r.next, 1); assert.equal(r.nextLabel, 'BYNDMOVE-1');
const audit = [...db.store].filter(([k]) => k.includes('/auditLogs/')).map(([, v]) => v);
assert.equal(audit.length, 1); assert.equal(audit[0].action, 'orderCounter.reset'); assert.deepEqual(audit[0].changes[0], { field: 'nextOrderNumber', from: '1004', to: '1' });
ok('after the test orders are deleted the next order is BYNDMOVE-1; one activity-log line says who changed it from 1004 to 1');

db = world(1003, [1001]); // one real order 1001 left: a start above it is allowed
const r2 = await resetCounter({ db, actor: owner, start: 1002 }); assert.equal(r2.next, 1002);
ok('a start number above every existing order is accepted');

for (const bad of [0, -3, 1.5, 'abc', '', 1000000, null]) await fails(async () => cleanStartNumber(bad), 'BAD_NUMBER');
assert.equal(cleanStartNumber('25'), 25);
ok('only whole numbers 1 to 999999 are accepted');

// the order functions really continue from the counter (0 -> 1)
const place = read('api/_lib/placeOrder.js');
assert.match(place, /counterSnap\.exists \? counterSnap\.data\(\)\.current : FIRST_ORDER_NUMBER - 1/);
const fn = read('api/order-counter.js');
assert.match(fn, /actor\.role !== 'owner'/); assert.match(fn, /action === 'reset'/);
const settings = read('src/pages/admin/Settings.jsx');
assert.match(settings, /<OrderCounterBox \/>/);
assert.ok(settings.indexOf("tabClass('checkout')") < settings.indexOf('<OrderCounterBox />'));
const box = read('src/components/admin/OrderCounterBox.jsx');
assert.match(box, /data-counter-confirm/); assert.match(box, /setConfirming\(true\)/);
for (const k of ['title', 'help', 'next', 'highest', 'noOrders', 'startLabel', 'reset', 'confirm', 'confirmYes', 'done', 'loadFailed']) { assert.ok(en.orderCounter[k], 'en ' + k); assert.ok(ar.orderCounter[k], 'ar ' + k); }
for (const k of ['NUMBER_IN_USE', 'BAD_NUMBER', 'FORBIDDEN', 'AUTH', 'BUSY', 'SERVER']) { assert.ok(en.orderCounter.err[k]); assert.ok(ar.orderCounter.err[k]); }
ok('the server function is owner-only; the box sits in Settings > Checkout with a two-step confirmation; all texts exist in both languages');
console.log('update74: all checks passed');
