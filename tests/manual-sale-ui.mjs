// Update 63: the "Add sale" screen, its helpers, the browser call, the Orders wiring, the exports and the dashboard split.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as M from '../src/utils/manualSale.js';
import { ordersToCsv } from '../src/utils/exports.js';
import { calcDashboard } from '../src/utils/stats.js';
import { canAddSales, can } from '../src/utils/roles.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = createRequire(import.meta.url);
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const L = (en, ar = en) => ({ en, ar });
const NOW = new Date('2026-12-13T10:00:00Z');

const mug = { id: 'col', name: L('Mug', 'كوب'), price: 90, stock: 3, countedOptions: ['c'], optionStock: { 'c.red': 3, 'c.blue': 0 },
  options: [{ id: 'c', type: 'color', label: L('Colour', 'اللون'), values: [{ id: 'red', label: L('Red', 'أحمر'), priceDelta: 10 }, { id: 'blue', label: L('Blue', 'أزرق'), priceDelta: 0 }] },
            { id: 't', type: 'text', label: L('Name') }] };
const hex = { id: 'mto', name: L('Hexagon', 'هكساجون'), price: 200, isPreorder: true, options: [] };
const plate = { id: 'plain', name: L('Plate'), price: 100, stock: 5, options: [] };

// 1. helpers
const sale = M.blankSale(new Date(2026, 11, 13, 22, 30)); assert.equal(sale.soldAt, '2026-12-13'); assert.equal(sale.payment, 'cash'); assert.equal(sale.lines.length, 1);
assert.deepEqual(M.pickableOptions(mug, {}).map((o) => o.id), ['c'], 'only colour / choice lists can be picked (custom texts go in the notes)');
assert.equal(M.suggestedPrice(mug, {}), '90'); assert.equal(M.suggestedPrice(mug, { c: 'red' }), '100'); assert.equal(M.suggestedPrice(hex, {}), '200');
assert.deepEqual(M.stockHint(hex, {}), { kind: 'made' }); assert.deepEqual(M.stockHint(plate, {}), { kind: 'left', n: 5 });
assert.deepEqual(M.stockHint(mug, {}), { kind: 'unknown' }); assert.deepEqual(M.stockHint(mug, { c: 'red' }), { kind: 'left', n: 3 }); assert.deepEqual(M.stockHint(mug, { c: 'blue' }), { kind: 'left', n: 0 });
assert.equal(M.missingCountedOption(mug, {}).id, 'c'); assert.equal(M.missingCountedOption(mug, { c: 'red' }), null); assert.equal(M.missingCountedOption(hex, {}), null);
ok('helpers: pickable options, suggested price, stock hint, a counted colour that still has to be picked');

// 2. totals and the payload
const form = { ...M.blankSale(NOW), source: ' WhatsApp ', payment: 'transfer', customerName: ' Hoda ', notes: 'ADHAM PRs', discount: '20', shipping: '50',
  lines: [{ kind: 'product', productId: 'mto', quantity: '2', unitPrice: '180', unitCost: '', selections: {}, priceTouched: true },
          { kind: 'free', name: ' Engraved plate ', quantity: '1', unitPrice: '120', unitCost: '55', selections: {} }] };
assert.deepEqual(M.saleTotals(form), { subtotal: 480, discount: 20, delivery: 50, total: 510 });
const pl = M.buildSalePayload(form);
assert.equal(pl.source, 'WhatsApp'); assert.equal(pl.paymentMethod, 'transfer'); assert.equal(pl.customer.name, 'Hoda'); assert.equal(pl.discount, 20); assert.equal(pl.shippingFee, 50);
assert.deepEqual(pl.items[0], { quantity: 2, unitPrice: 180, productId: 'mto', selections: {} });
assert.deepEqual(pl.items[1], { quantity: 1, unitPrice: 120, unitCost: 55, name: 'Engraved plate' });
const empty = M.buildSalePayload({ ...form, discount: '', shipping: '', lines: [{ kind: 'product', productId: 'plain', quantity: '1', unitPrice: '', unitCost: '', selections: {} }] });
assert.equal(empty.discount, 0); assert.equal(empty.shippingFee, 0); assert.ok(!('unitPrice' in empty.items[0]), 'an empty price is left out: the server uses the shop price');
ok('totals (480 - 20 + 50 = 510) and the payload; empty boxes are left out');

// 3. problems found BEFORE asking the server
const prods = [mug, hex, plate]; const P = (patch) => M.saleProblem({ ...form, ...patch }, prods);
assert.equal(P({}), ''); assert.equal(P({ lines: [] }), 'EMPTY_SALE'); assert.equal(P({ soldAt: '' }), 'BAD_DATE');
assert.equal(P({ lines: [{ ...form.lines[0], quantity: '0' }] }), 'BAD_ITEM'); assert.equal(P({ lines: [{ ...form.lines[0], quantity: '1.5' }] }), 'BAD_ITEM');
assert.equal(P({ lines: [{ ...form.lines[1], name: '  ' }] }), 'BAD_ITEM'); assert.equal(P({ lines: [{ ...form.lines[1], unitPrice: '' }] }), 'BAD_AMOUNT');
assert.equal(P({ lines: [{ ...form.lines[0], productId: '' }] }), 'NO_PRODUCT'); assert.equal(P({ lines: [{ ...form.lines[0], unitPrice: '-3' }] }), 'BAD_AMOUNT');
assert.equal(P({ lines: [{ kind: 'product', productId: 'col', quantity: '1', unitPrice: '', selections: {} }] }), 'BAD_OPTION');
assert.equal(P({ discount: '9999' }), 'BAD_AMOUNT');
ok('the screen finds an empty sale, a bad quantity, a free item without name or price, no product, a missing colour and a too big discount');

// 4. showing and counting
const orders = [
  { id: '1', manual: true, source: 'WhatsApp', status: 'delivered', totalAmount: 360, statusHistory: [{ status: 'delivered', timestamp: '2026-12-10T10:00:00Z' }], items: [{ quantity: 2, unitCost: 80 }] },
  { id: '2', manual: true, source: 'whatsapp', status: 'delivered', totalAmount: 100, statusHistory: [{ status: 'delivered', timestamp: '2026-12-11T10:00:00Z' }], items: [] },
  { id: '3', manual: true, source: 'Event', status: 'returned', totalAmount: 50, statusHistory: [], items: [] },
  { id: '4', status: 'delivered', totalAmount: 500, statusHistory: [{ status: 'delivered', timestamp: '2026-12-12T10:00:00Z' }], items: [{ quantity: 1, unitCost: 100 }], createdAt: { seconds: Date.parse('2026-12-12T10:00:00Z') / 1000 } },
];
assert.deepEqual(M.usedSources(orders), ['WhatsApp', 'Event'], 'sources already used are suggested again, no duplicates');
assert.equal(M.isOutsideSale(orders[0]), true); assert.equal(M.isOutsideSale(orders[3]), false); assert.equal(M.saleSource(orders[3]), '');
const split = M.revenueBySource(orders, 'thisMonth', NOW);
assert.equal(split.outside, 460); assert.equal(split.website, 500); assert.equal(split.outsideCount, 2); assert.equal(split.hasOutside, true);
assert.equal(M.revenueBySource([orders[3]], 'all', NOW).hasOutside, false);
const dash = calcDashboard({ orders, products: [], costs: {}, expenses: [], period: 'thisMonth', now: NOW });
assert.equal(dash.sales.revenue, 960, 'the dashboard total already includes the outside sales'); assert.equal(dash.split.outside, 460);
ok('dashboard: one total of 960 (website 500 + outside 460), split shown only when outside sales exist; sources are suggested again');

// 5. exports and roles
const csv = ordersToCsv(orders, { language: 'en', t: (k) => k, includeCourierFee: false });
assert.match(csv.split('\n')[0], /exports\.source/); assert.match(csv, /WhatsApp/); assert.match(csv, /exports\.website/);
assert.equal(canAddSales('owner'), true); assert.equal(canAddSales('manager'), true); assert.equal(canAddSales('staff'), false); assert.equal(canAddSales(undefined), false);
assert.ok(can('staff', 'orders'));
ok('the export has a Source column (WhatsApp / Website); only owners and managers can add a sale');

// 6. the browser call
const outfile = path.join(root, 'tests', `.ms-svc-${process.pid}.cjs`);
await build({ stdin: { contents: `export * from ${JSON.stringify(root + '/src/firebase/manualSale.service.js')};`, resolveDir: root, loader: 'js' }, bundle: true, format: 'cjs', platform: 'node', outfile, logLevel: 'error',
  plugins: [{ name: 'f', setup(b) { b.onResolve({ filter: /\/config$/ }, () => ({ path: 'c', namespace: 'f' })); b.onLoad({ filter: /.*/, namespace: 'f' }, () => ({ loader: 'js', contents: 'export const auth = { currentUser: { getIdToken: async () => "TOKEN" } };' })); } }] });
const svc = R(outfile); fs.rmSync(outfile, { force: true });
let seen; globalThis.fetch = async (url, init) => { seen = { url, init }; return { json: async () => ({ ok: true, orderId: 'o1', orderNumberLabel: 'BYNDMOVE-1004', totalAmount: 10 }) }; };
const res = await svc.recordManualSale({ items: [] });
assert.equal(seen.url, '/api/manual-sale'); assert.equal(seen.init.method, 'POST'); assert.equal(seen.init.headers.Authorization, 'Bearer TOKEN'); assert.equal(res.orderNumberLabel, 'BYNDMOVE-1004');
globalThis.fetch = async () => { throw new Error('offline'); }; assert.deepEqual(await svc.recordManualSale({}), { ok: false, error: 'NETWORK' });
globalThis.fetch = async () => ({ json: async () => { throw new Error('html'); } }); assert.deepEqual(await svc.recordManualSale({}), { ok: false, error: 'SERVER' });
ok('the browser sends the login token to /api/manual-sale; "offline" and a broken answer give clear codes, never a crash');

// 7. the real form, drawn on the server
const out2 = path.join(root, 'tests', `.ms-form-${process.pid}.cjs`);
await build({ stdin: { contents: `import F from ${JSON.stringify(root + '/src/components/admin/ManualSaleForm.jsx')}; module.exports = F;`, resolveDir: root, loader: 'js' }, bundle: true, format: 'cjs', platform: 'node', outfile: out2, logLevel: 'error', jsx: 'automatic',
  define: { 'import.meta.env': '{}' }, external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/server'],
  plugins: [{ name: 's', setup(b) {
    b.onResolve({ filter: /^react-i18next$/ }, (a) => ({ path: a.path, namespace: 'st' }));
    b.onResolve({ filter: /firebase\/manualSale\.service$/ }, (a) => ({ path: a.path, namespace: 'st2' }));
    b.onLoad({ filter: /.*/, namespace: 'st' }, () => ({ contents: "export const useTranslation=()=>({t:(k)=>k});", loader: 'js' }));
    b.onLoad({ filter: /.*/, namespace: 'st2' }, () => ({ contents: 'export const recordManualSale = async () => ({ ok: true });', loader: 'js' }));
  } }] });
const Form = R(out2); fs.rmSync(out2, { force: true });
const React = R('react'); const { renderToString } = R('react-dom/server');
const html = renderToString(React.createElement(Form, { products: [mug, hex, plate, { id: 'old', name: L('Old'), deleted: true, price: 1 }], knownSources: ['Etsy friends'], language: 'en', now: NOW }));
for (const k of ['manualSale.title', 'manualSale.date', 'manualSale.source', 'manualSale.payment', 'manualSale.items', 'manualSale.addProduct', 'manualSale.addFree', 'manualSale.save', 'manualSale.cancel', 'manualSale.discount', 'manualSale.delivery', 'manualSale.notes']) assert.ok(html.includes(k), `missing ${k}`);
assert.match(html, /value="2026-12-13"/); assert.match(html, /<datalist id="sale-sources">/); assert.match(html, /value="Etsy friends"/); assert.match(html, /value="manualSale\.sources\.whatsapp"/);
assert.ok(html.indexOf('>Hexagon<') < html.indexOf('>Mug<'), 'products are listed A to Z'); assert.ok(!html.includes('>Old<'), 'a deleted product is not offered');
ok('the real form draws: date = today, source box with suggestions (incl. sources already used), products A-Z without deleted ones, both add buttons, totals and Save');

// 8. wiring + texts
const orderPage = fs.readFileSync(path.join(root, 'src/pages/admin/Orders.jsx'), 'utf8');
assert.match(orderPage, /canSale && !showSale/); assert.match(orderPage, /canSale && showSale/); assert.match(orderPage, /orders\.some\(isOutsideSale\)/); assert.match(orderPage, /manualSale\.badge/);
const en = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/en.json'), 'utf8')); const ar = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/ar.json'), 'utf8'));
const flat = (d, p = '') => Object.entries(d).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, p + k + '.') : [p + k]));
const E = flat(en.manualSale).sort(); const A = flat(ar.manualSale).sort(); assert.deepEqual(E, A, 'manualSale texts differ between English and Arabic');
for (const code of ['SERVER', 'NETWORK', 'AUTH', 'FORBIDDEN', 'EMPTY_SALE', 'NO_PRODUCT', 'BAD_ITEM', 'BAD_AMOUNT', 'BAD_DATE', 'BAD_OPTION', 'OUT_OF_STOCK', 'UNAVAILABLE']) assert.ok(en.manualSale.err[code] && ar.manualSale.err[code], code);
for (const key of ['stats.salesSplit', 'exports.source', 'exports.website']) { assert.ok(key.split('.').reduce((o, k) => o?.[k], en)); assert.ok(key.split('.').reduce((o, k) => o?.[k], ar)); }
ok('Orders page: button only for owners/managers, source filter, badge; every English text has an Arabic one, every error code has a message');
console.log('manual-sale-ui: all checks passed');
