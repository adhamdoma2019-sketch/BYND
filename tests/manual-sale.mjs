// Update 63: a sale made OUTSIDE the website (WhatsApp, Instagram, in person...). Real server code, pretend database.
import assert from 'node:assert/strict';
import { validateManualSale, recordManualSale, runManualSale, cleanSoldAt } from '../api/_lib/manualSale.js';
import { placeOrder, validateInput } from '../api/_lib/placeOrder.js';
import { calcProfit } from '../src/utils/profit.js';
import { stockToRestoreDetailed, stockToRestore } from '../src/utils/orderRules.js';

const L = (en, ar = en) => ({ en, ar });
const world = () => {
  const store = new Map(Object.entries({
    'tenants/bynd': { slug: 'bynd', isActive: true, orderPrefix: 'BYNDMOVE' },
    'users/owner1': { tenantId: 'bynd', role: 'owner', active: true, name: 'Adham', email: 'o@x.com' },
    'users/mgr1': { tenantId: 'bynd', role: 'manager', active: true, name: 'Mona', email: 'm@x.com' },
    'users/staff1': { tenantId: 'bynd', role: 'staff', active: true, name: 'Sam', email: 's@x.com' },
    'users/off1': { tenantId: 'bynd', role: 'manager', active: false, name: 'Off', email: 'f@x.com' },
    // made to order product (never uses stock)
    'products/mto': { tenantId: 'bynd', name: L('Hexagon', 'هكساجون'), price: 200, stock: 0, isPreorder: true, preorderStyle: 'madeToOrder', isActive: true, deleted: false, imageUrl: 'https://a/h.jpg' },
    'productCosts/mto': { tenantId: 'bynd', costPrice: 80, optionCosts: {} },
    // plain counted product
    'products/plain': { tenantId: 'bynd', name: L('Plate'), price: 100, stock: 5, isActive: true, deleted: false },
    'productCosts/plain': { tenantId: 'bynd', costPrice: 40, optionCosts: {} },
    // stock first, then made to order
    'products/back': { tenantId: 'bynd', name: L('Cap'), price: 50, stock: 1, backorder: true, isActive: true, deleted: false },
    // counted per colour
    'products/col': { tenantId: 'bynd', name: L('Mug'), price: 90, stock: 3, countedOptions: ['c'], optionStock: { 'c.red': 3, 'c.blue': 0 }, isActive: true, deleted: false,
      options: [{ id: 'c', type: 'color', required: true, label: L('Colour', 'اللون'), values: [{ id: 'red', label: L('Red', 'أحمر'), color: '#f00', priceDelta: 10 }, { id: 'blue', label: L('Blue', 'أزرق'), color: '#00f', priceDelta: 0 }] }] },
    'productCosts/col': { tenantId: 'bynd', costPrice: 30, optionCosts: { 'c.red': 5 } },
    'products/hidden': { tenantId: 'bynd', name: L('Hidden'), price: 10, stock: 9, isActive: false, deleted: false },
    'products/gone': { tenantId: 'bynd', name: L('Gone'), price: 10, stock: 9, isActive: true, deleted: true },
    'products/foreign': { tenantId: 'other', name: L('Foreign'), price: 10, stock: 9, isActive: true, deleted: false },
  }));
  let auto = 0; let chain = Promise.resolve();
  const ref = (cc, id) => ({ col: cc, id, path: `${cc}/${id}`, get: async () => snap(ref(cc, id)),
    collection: (sub) => ({ doc: (sid) => ref(`${cc}/${id}/${sub}`, sid ?? `auto${++auto}`), add: async (d) => { store.set(`${cc}/${id}/${sub}/a${++auto}`, d); } }) });
  const snap = (r) => ({ exists: store.has(r.path), id: r.id, data: () => structuredClone(store.get(r.path)) });
  return { store, collection: (cc) => ({ doc: (id) => ref(cc, id ?? `auto${++auto}`) }),
    runTransaction(fn) {
      const run = async () => { const w = []; const tx = { getAll: async (...r) => r.map(snap), update: (r, d) => w.push(['u', r, d]), set: (r, d, op) => w.push(['s', r, d, op]) };
        const out = await fn(tx); for (const [k, r, d, op] of w) store.set(r.path, k === 'u' ? { ...store.get(r.path), ...d } : (op?.merge ? { ...(store.get(r.path) || {}), ...d } : d)); return out; };
      const p = chain.then(run, run); chain = p.catch(() => {}); return p; } };
};
const auth = { verifyIdToken: async (t) => { if (t.startsWith('tok-')) return { uid: t.slice(4) }; throw new Error('bad'); } };
const NOW = new Date('2026-12-13T10:00:00Z');
const owner = { uid: 'owner1', email: 'o@x.com', name: 'Adham', tenantId: 'bynd', role: 'owner' };
const sale = (db, extra = {}, items) => recordManualSale(db, owner, validateManualSale({ source: 'WhatsApp', items: items || [{ productId: 'mto', quantity: 2, unitPrice: 180 }], ...extra }, NOW), NOW);
const orders = (db) => [...db.store].filter(([k]) => /^orders\/[^/]+$/.test(k)).map(([, v]) => v);
const fails = async (fn, code) => { try { await fn(); } catch (e) { assert.equal(e.code, code, `expected ${code}, got ${e.code}: ${e.message}`); return e; } assert.fail(`expected ${code}`); };
let n = 0; const ok = (l) => console.log('  ok', ++n, l);

// 1. a product line: saved as a delivered order marked manual, the price typed by the team wins, cost comes from the private cost
let db = world();
const r1 = await sale(db);
const o1 = orders(db)[0];
assert.equal(r1.orderNumberLabel, 'BYNDMOVE-1001'); assert.equal(o1.status, 'delivered'); assert.equal(o1.manual, true); assert.equal(o1.source, 'WhatsApp');
assert.equal(o1.totalAmount, 360); assert.equal(o1.subtotal, 360); assert.equal(o1.items[0].unitPrice, 180); assert.equal(o1.items[0].unitCost, 80); assert.equal(o1.items[0].name.ar, 'هكساجون');
assert.equal(o1.paymentMethod, 'cash'); assert.deepEqual(o1.recordedBy, { uid: 'owner1', name: 'Adham' }); assert.equal(o1.statusHistory[0].status, 'delivered');
ok('a sale becomes a delivered order marked manual with its source, total 360, typed price kept, cost from the private cost');

// 2. numbers continue the website sequence; empty price = the shop's normal price
const web = await placeOrder(db, validateInput({ tenantId: 'bynd', customer: { name: 'Ali Hassan', phone: '01000000000', city: 'Cairo', street: 'Nile Street' }, items: [{ productId: 'mto', quantity: 1, selections: {} }] }));
assert.equal(web.orderNumberLabel, 'BYNDMOVE-1002');
const r2 = await sale(db, {}, [{ productId: 'mto', quantity: 1 }]);
assert.equal(r2.orderNumberLabel, 'BYNDMOVE-1003'); assert.equal(r2.totalAmount, 200);
ok('numbers continue the same sequence as website orders (1001, 1002, 1003); an empty price uses the shop price');

// 3. free item, discount, delivery charge, payment, customer, notes
db = world();
await sale(db, { discount: 20, shippingFee: 50, paymentMethod: 'transfer', customer: { name: 'Hoda', phone: '0100' }, notes: 'Custom title ADHAM PRs', source: 'Instagram' },
  [{ name: 'Special engraved plate', quantity: 3, unitPrice: 120, unitCost: 55 }, { productId: 'mto', quantity: 1, unitPrice: 200 }]);
const o3 = orders(db)[0];
assert.equal(o3.subtotal, 560); assert.equal(o3.discount, 20); assert.equal(o3.shippingFee, 50); assert.equal(o3.totalAmount, 590); assert.equal(o3.paymentMethod, 'transfer');
assert.equal(o3.items[0].name.en, 'Special engraved plate'); assert.equal(o3.items[0].unitCost, 55); assert.ok(!('productId' in o3.items[0]));
assert.equal(o3.customer.name, 'Hoda'); assert.equal(o3.customer.notes, 'Custom title ADHAM PRs'); assert.equal(o3.shipping.fee, 50);
ok('free item + discount + delivery charge + payment + customer + notes: total 560 - 20 + 50 = 590');

// 4. stock: a counted product loses the units and gets a history line; not enough stock is refused and nothing is saved
db = world();
await sale(db, {}, [{ productId: 'plain', quantity: 2, unitPrice: 100 }]);
assert.equal(db.store.get('products/plain').stock, 3);
const mv = [...db.store].filter(([k]) => k.includes('/stockMovements/')).map(([, v]) => v);
assert.equal(mv.length, 1); assert.equal(mv[0].delta, -2); assert.equal(mv[0].stockAfter, 3); assert.equal(mv[0].actorUid, 'owner1'); assert.match(mv[0].note, /WhatsApp/);
const before = orders(db).length;
const e4 = await fails(() => sale(db, {}, [{ productId: 'plain', quantity: 4, unitPrice: 100 }]), 'OUT_OF_STOCK');
assert.equal(e4.meta.stock, 3); assert.equal(orders(db).length, before); assert.equal(db.store.get('products/plain').stock, 3);
ok('a counted product loses the units (5 -> 3) with a stock-history line; selling more than is left is refused and nothing changes');

// 5. made to order never touches stock; "stock first" becomes made-to-order when short
db = world();
await sale(db, {}, [{ productId: 'mto', quantity: 5, unitPrice: 200 }]); assert.equal(db.store.get('products/mto').stock, 0);
await sale(db, {}, [{ productId: 'back', quantity: 3, unitPrice: 50 }]);
const ob = orders(db).find((o) => o.items[0].productId === 'back'); assert.equal(ob.items[0].isPreorder, true); assert.equal(ob.items[0].backorder, true); assert.equal(db.store.get('products/back').stock, 1);
ok('made-to-order products never use stock; a "stock first" product that runs short is saved as made to order');

// 6. counted by colour: the chosen colour must be given, its own number goes down, the colour is saved on the line
db = world();
await fails(() => sale(db, {}, [{ productId: 'col', quantity: 1, unitPrice: 90, selections: {} }]), 'BAD_OPTION');
await fails(() => sale(db, {}, [{ productId: 'col', quantity: 1, unitPrice: 90, selections: { c: 'blue' } }]), 'OUT_OF_STOCK');
await sale(db, {}, [{ productId: 'col', quantity: 2, selections: { c: 'red' } }]);
const col = db.store.get('products/col'); assert.equal(col.optionStock['c.red'], 1); assert.equal(col.stock, 1); // the product's own number = total of the colour list (red 1 + blue 0)
const oc = orders(db)[0].items[0]; assert.deepEqual(oc.stockKeys, ['c.red']); assert.equal(oc.options[0].value.en, 'Red'); assert.equal(oc.unitPrice, 100); assert.equal(oc.unitCost, 35);
assert.equal(oc.options[0].color, '#f00');
ok('counted by colour: a missing or sold-out colour is refused; Red loses 2 units; price 90 + 10 for red, cost 30 + 5');

// 7. validation
const V = (b) => validateManualSale({ items: [{ productId: 'mto', quantity: 1, unitPrice: 10 }], ...b }, NOW);
await fails(async () => validateManualSale({ items: [] }, NOW), 'EMPTY_SALE');
await fails(async () => validateManualSale({}, NOW), 'EMPTY_SALE');
await fails(async () => V({ items: [{ productId: 'mto', quantity: 0, unitPrice: 10 }] }), 'BAD_ITEM');
await fails(async () => V({ items: [{ productId: 'mto', quantity: 1.5, unitPrice: 10 }] }), 'BAD_ITEM');
await fails(async () => V({ items: [{ productId: 'mto', quantity: 501, unitPrice: 10 }] }), 'BAD_ITEM');
await fails(async () => V({ items: [{ name: '', quantity: 1, unitPrice: 10 }] }), 'BAD_ITEM');
await fails(async () => V({ items: [{ name: 'Thing', quantity: 1 }] }), 'BAD_AMOUNT');
await fails(async () => V({ items: [{ productId: 'mto', quantity: 1, unitPrice: -5 }] }), 'BAD_AMOUNT');
await fails(async () => V({ items: [{ productId: 'mto', quantity: 1, unitPrice: 'abc' }] }), 'BAD_AMOUNT');
await fails(async () => V({ items: [{ productId: 'mto', quantity: 1, unitPrice: 2e6 }] }), 'BAD_AMOUNT');
await fails(async () => V({ discount: -1 }), 'BAD_AMOUNT');
await fails(async () => V({ items: Array.from({ length: 21 }, () => ({ productId: 'mto', quantity: 1, unitPrice: 1 })) }), 'BAD_ITEM');
db = world(); await fails(() => sale(db, { discount: 999 }, [{ productId: 'mto', quantity: 1, unitPrice: 10 }]), 'BAD_AMOUNT');
assert.equal(V({ source: '   ' }).source, 'Other'); assert.equal(V({ source: 'x'.repeat(100) }).source.length, 40); assert.equal(V({ paymentMethod: 'bitcoin' }).paymentMethod, 'cash');
assert.equal(V({ notes: 'n'.repeat(500) }).notes.length, 300);
ok('bad quantities, prices, discounts, empty sales, a free item without a name or price and too many lines are refused; texts are cut');

// 8. dates: today = now; an older day is stamped at midday of that day; future and nonsense are refused
assert.equal(cleanSoldAt('', NOW), '2026-12-13'); assert.equal(cleanSoldAt('2026-12-14', NOW), '2026-12-14');
await fails(async () => cleanSoldAt('2026-12-20', NOW), 'BAD_DATE'); await fails(async () => cleanSoldAt('2026-02-31', NOW), 'BAD_DATE');
await fails(async () => cleanSoldAt('12/10/2026', NOW), 'BAD_DATE'); await fails(async () => cleanSoldAt('2019-01-01', NOW), 'BAD_DATE');
db = world(); await sale(db, { soldAt: '2026-11-20' });
const od = orders(db)[0]; assert.equal(od.statusHistory[0].timestamp, '2026-11-20T12:00:00.000Z'); assert.equal(od.createdAt.seconds, Date.parse('2026-11-20T12:00:00Z') / 1000); assert.equal(od.soldAt, '2026-11-20');
const rep = calcProfit(orders(db), [], 'lastMonth', NOW); assert.equal(rep.revenue, 360); assert.equal(rep.deliveredCount, 1);
assert.equal(calcProfit(orders(db), [], 'thisMonth', NOW).revenue, 0);
ok('a sale dated 20 November is counted in November (last month), not in December');

// 9. reports: the sale is in the revenue, the cost is in the profit, next to website orders
db = world(); await sale(db, {}, [{ productId: 'mto', quantity: 2, unitPrice: 180 }]);
const p = calcProfit(orders(db), [], 'all', NOW); assert.equal(p.revenue, 360); assert.equal(p.cogs, 160); assert.equal(p.grossProfit, 200);
ok('revenue 360, cost 160, gross profit 200 come out of the normal profit report');

// 10. who may call it: needs a login, owners and managers only, never switched-off people; the shop comes from the login
db = world();
const call = (authorization, body) => runManualSale({ db, auth, authorization, body: { source: 'WhatsApp', items: [{ productId: 'mto', quantity: 1, unitPrice: 10 }], ...body }, now: NOW });
await fails(() => call('', {}), 'AUTH'); await fails(() => call('Bearer nonsense', {}), 'AUTH');
await fails(() => call('Bearer tok-staff1', {}), 'FORBIDDEN'); await fails(() => call('Bearer tok-off1', {}), 'FORBIDDEN'); await fails(() => call('Bearer tok-nobody', {}), 'FORBIDDEN');
assert.equal(orders(db).length, 0);
const a = await call('Bearer tok-mgr1', {}); const b = await call('Bearer tok-owner1', { tenantId: 'other' });
assert.equal(orders(db).length, 2); assert.ok(orders(db).every((o) => o.tenantId === 'bynd'), 'a tenantId in the request is ignored');
assert.ok(a.orderNumberLabel && b.orderNumberLabel !== a.orderNumberLabel);
await fails(() => call('Bearer tok-owner1', { items: [{ productId: 'foreign', quantity: 1, unitPrice: 1 }] }), 'UNAVAILABLE');
await fails(() => call('Bearer tok-owner1', { items: [{ productId: 'gone', quantity: 1, unitPrice: 1 }] }), 'UNAVAILABLE');
await fails(() => call('Bearer tok-owner1', { items: [{ productId: 'nope', quantity: 1, unitPrice: 1 }] }), 'UNAVAILABLE');
await call('Bearer tok-owner1', { items: [{ productId: 'hidden', quantity: 1, unitPrice: 10 }] }); // a hidden (not active) product may still be sold
const audit = [...db.store].filter(([k]) => k.includes('/auditLogs/')).map(([, v]) => v);
assert.ok(audit.length >= 2 && audit[0].action === 'order.manual');
ok('login needed; staff, switched-off and unknown people refused; the shop comes from the login; other-shop and deleted products refused; activity log written');

// 11. giving stock back: a returned manual sale puts the units back; a free item never breaks the return
const order = { items: [{ productId: 'plain', quantity: 2, isPreorder: false, stockKeys: [] }, { name: { en: 'Free' }, quantity: 1, isPreorder: true }, { name: { en: 'Free2' }, quantity: 1 }] };
assert.deepEqual(stockToRestoreDetailed(order).map((x) => [x.productId, x.quantity]), [['plain', 2]]);
assert.deepEqual(stockToRestore(order), [{ productId: 'plain', quantity: 2 }]);
ok('returning a sale gives stock back for product lines and safely skips free items');
console.log('manual-sale: all checks passed');
