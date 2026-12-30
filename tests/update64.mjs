// Update 64: the launch fixes (courier gets the flat number, the thank-you page survives a refresh,
// the admin shows new orders, the phone hero, the section heading, the editable tagline, the offer row).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOrderMessage } from '../api/_lib/telegram.js';
import { orderSummary, readLastOrder, saveLastOrder, clearLastOrder } from '../src/utils/lastOrder.js';
import { newOrderIds, countNewOrders, readOrdersSeen, markOrdersSeen } from '../src/utils/newOrders.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let n = 0;
const ok = (l) => console.log('  ok', ++n, l);

// ----- 1. the courier gets the floor and the apartment -----
const base = { orderType: 'normal', totalAmount: 500, customer: { name: 'Ali', phone: '0100', address: '1 Nile St, Building 4, Cairo' }, items: [] };
const withFlat = buildOrderMessage({ order: { ...base, customer: { ...base.customer, floor: '3', apartment: '12' } }, orderNumberLabel: 'BYNDMOVE-1001' }, 'en');
assert.match(withFlat, /Floor: 3/);
assert.match(withFlat, /Apartment: 12/);
const arMsg = buildOrderMessage({ order: { ...base, customer: { ...base.customer, floor: '3', apartment: '12' } }, orderNumberLabel: 'BYNDMOVE-1001' }, 'ar');
assert.match(arMsg, /الدور: 3/);
assert.match(arMsg, /الشقة: 12/);
const noFlat = buildOrderMessage({ order: base, orderNumberLabel: 'BYNDMOVE-1001' }, 'en');
assert.doesNotMatch(noFlat, /Floor|Apartment/);
const half = buildOrderMessage({ order: { ...base, customer: { ...base.customer, floor: '3' } }, orderNumberLabel: 'BYNDMOVE-1001' }, 'en');
assert.match(half, /Floor: 3/);
assert.doesNotMatch(half, /Apartment/);
ok('the Telegram order message carries the floor and the apartment, and drops each one when it is empty');

// ----- 2. the thank-you page remembers the order -----
const store = new Map();
globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
assert.equal(readLastOrder('bynd'), null);
const saved = saveLastOrder('bynd', { orderNumberLabel: 'BYNDMOVE-1002', totalAmount: 900, orderType: 'preorder', receipt: { total: 900 }, walls: [{ id: 'w' }] });
assert.equal(saved.orderNumberLabel, 'BYNDMOVE-1002');
const back = readLastOrder('bynd');
assert.equal(back.orderNumberLabel, 'BYNDMOVE-1002');
assert.equal(back.totalAmount, 900);
assert.equal(back.orderType, 'preorder');
assert.deepEqual(back.receipt, { total: 900 });
assert.deepEqual(back.walls, [{ id: 'w' }]);
assert.equal(readLastOrder('other-shop'), null, 'each shop keeps its own');
assert.equal(readLastOrder('bynd', Date.now() + 8 * 24 * 60 * 60 * 1000), null, 'an old one is dropped');
assert.equal(orderSummary({}), null);
store.set('lastOrder:broken', '{not json');
assert.equal(readLastOrder('broken'), null, 'a broken entry never breaks the page');
clearLastOrder('bynd');
assert.equal(readLastOrder('bynd'), null);
ok('the last order is kept for the thank-you page, per shop, dropped after a week, and a broken entry is ignored');

// ----- 3. new orders in the admin -----
const now = Date.now();
const orders = [
  { id: 'a', createdAt: { seconds: Math.floor((now - 60_000) / 1000) } },
  { id: 'b', createdAt: { seconds: Math.floor((now - 7200_000) / 1000) } },
  { id: 'c', manual: true, createdAt: { seconds: Math.floor((now - 60_000) / 1000) } },
];
assert.deepEqual(newOrderIds(orders, now - 3600_000), ['a']);
assert.equal(countNewOrders(orders, now - 3600_000), 1);
assert.deepEqual(newOrderIds(orders, 0), ['a', 'b'], 'never looked = everything is new, hand-recorded sales are not');
markOrdersSeen('bynd', now);
assert.equal(readOrdersSeen('bynd'), now);
ok('new orders = placed since the last visit, hand-recorded sales are not counted');

// ----- 4. the screens use them -----
const dash = read('src/components/admin/DashboardStats.jsx');
assert.match(dash, /data-new-orders=\{fresh\}/);
const ordersPage = read('src/pages/admin/Orders.jsx');
assert.match(ordersPage, /setFreshIds\(newOrderIds\(list, readOrdersSeen\(tenant\.id\)\)\)/);
assert.match(ordersPage, /markOrdersSeen\(tenant\.id\)/);
assert.match(ordersPage, /freshIds\.includes\(order\.id\)/);
ok('the dashboard says how many are new and the orders screen marks them');

// ----- 5. the phone hero, the heading, the tagline, the offer row, the WhatsApp button -----
const hero = read('src/components/storefront/Hero.jsx');
assert.match(hero, /<FitHeadline/, 'update 79: the headline is one line that shrinks to fit (a typed break counts as a space)');
assert.match(hero, /hidden h-11 w-11[^']*sm:flex/, 'the arrows are off on phones (they sat on the headline)');
assert.match(hero, /sm:px-16/, 'the text starts clear of the arrows on bigger screens');
assert.match(hero, /pb-16/, 'the button clears the dots on phones');
const home = read('src/pages/storefront/StorefrontHome.jsx');
assert.match(home, /tracking-\[0\.08em\]/);
assert.match(home, /language === 'ar' \? '' :/, 'no letter spacing in Arabic (the letters join)');
const card = read('src/components/storefront/ProductCard.jsx');
assert.match(card, /min-h-\[1\.25rem\][\s\S]{0,90}data-card-offer/);
assert.match(card, /mt-auto flex min-h-\[44px\] items-center justify-center rounded bg-ink/, 'the button sits at the bottom of every card (update 82: the look is shared by the plain element and the quick-add button)');
const floating = read('src/components/storefront/FloatingWhatsApp.jsx');
assert.match(floating, /pathname\.includes\('\/product\/'\) \|\| pathname\.includes\('\/checkout'\)/);
assert.match(floating, /crowdedOnPhone \? 'hidden md:flex ' : 'flex '/);
const settings = read('src/pages/admin/Settings.jsx');
assert.match(settings, /rows=\{2\}[\s\S]{0,120}headlineEn/);
const form = read('src/utils/settingsForm.js');
assert.match(form, /const keepLines/);
const en = JSON.parse(read('src/i18n/en.json'));
const ar = JSON.parse(read('src/i18n/ar.json'));
assert.equal(en.storefront.collection, 'The Collection');
assert.ok(ar.storefront.collection);
for (const d of [en, ar]) {
  assert.ok(d.stats.newOrders && d.orders.newOrders && d.orders.newBadge && d.settingsPage.headLinesHelp);
}
ok('hero, heading, tagline, offer row, WhatsApp button and the new texts are all in place (both languages)');

// ----- 6. the logo: favicon, share card, wordmark in the heading -----
const index = read('index.html');
assert.doesNotMatch(index, /<title>The Workshop<\/title>/);
assert.match(index, /<title>BYNDMOVE/);
assert.match(index, /rel="icon" href="\/favicon.ico"/);
assert.match(index, /type="image\/svg\+xml" href="\/favicon.svg"/);
assert.match(index, /rel="apple-touch-icon"/);
assert.match(index, /property="og:image" content="https:\/\/[^"]+\/og-image\.png"/);
assert.match(index, /property="og:image:width" content="1200"/);
assert.match(index, /name="twitter:card" content="summary_large_image"/);
for (const f of ['public/favicon.ico', 'public/favicon.svg', 'public/apple-touch-icon.png', 'public/og-image.png']) {
  assert.ok(fs.existsSync(path.join(root, f)), f + ' exists');
}
const mark = read('src/components/storefront/BrandWordmark.jsx');
assert.match(mark, /currentColor/, 'the wordmark follows the heading colour (light and dark)');
assert.match(mark, /WORDMARK_VIEWBOX/);
const strip = read('src/components/storefront/StoryStrip.jsx');
assert.match(strip, /BrandWordmark/);
assert.match(strip, /titleParts/);
ok('favicon, share card and the wordmark inside the brand-story heading');
console.log(`\nALL ${n} UPDATE-64 CHECKS PASSED`);
