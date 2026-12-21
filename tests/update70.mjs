// Update 70: checkout fixes from the owner's review (tab titles, optional floor/apartment, cart badge,
// price bar, receipt address, Arabic wording, honeypot, "added" confirmation).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveFieldSettings as browserResolve } from '../src/utils/checkoutFields.js';
import { resolveFieldSettings as serverResolve } from '../api/_lib/fields.js';
import { checkField as browserCheck } from '../src/utils/contactChecks.js';
import { checkField as serverCheck } from '../api/_lib/contactChecks.js';
import { receiptModel } from '../src/utils/receipt.js';
import { buildReceipt } from '../api/_lib/receipt.js';
import { fixArabicCounts } from '../src/utils/arabicCount.js';
import { groupCartRows } from '../src/utils/wallGroups.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// 1. tab titles
assert.match(read('src/pages/storefront/Checkout.jsx'), /usePageMeta\(`\$\{t\('checkout\.title'\)\} — \$\{shopName\}`/);
assert.match(read('src/pages/storefront/OrderConfirmation.jsx'), /usePageMeta\(`\$\{t\('checkout\.orderPlacedTitle'\)\} — \$\{shopName\}`/);
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));
assert.equal(en.checkout.orderPlacedTitle, 'Order placed'); assert.ok(ar.checkout.orderPlacedTitle);
ok('checkout and thank-you set their own tab title');

// 3. floor + apartment never required, "-" accepted, server = browser
const saved = { floor: { show: true, required: true }, apartment: { show: true, required: true }, street: { show: true, required: true } };
for (const r of [browserResolve(saved, 9), serverResolve(saved, 9)]) {
  assert.deepEqual(r.floor, { show: true, required: false });
  assert.deepEqual(r.apartment, { show: true, required: false });
  assert.equal(r.street.required, true, 'other fields keep the shop setting');
}
for (const check of [browserCheck, serverCheck]) {
  for (const v of ['-', '--', 'N/A', 'Ground', '3', '']) assert.equal(check('floor', v).ok, true, 'floor ' + v);
  assert.equal(check('apartment', '-').ok, true);
  assert.equal(check('building', '-').ok, false, 'a building still needs a real value');
  assert.equal(check('floor', '@@').ok, false);
}
ok('floor / apartment optional on both sides, "-" and "N/A" accepted, symbols still refused');

// 5. cart badge counts what the cart shows (a wall = one entry)
const items = [
  { productId: 'p', quantity: 2, selections: { c: 'black' } },
  { productId: 'p', quantity: 1, selections: { c: 'blue' } },
  { productId: 'w', quantity: 3, wallId: 'w1' }, { productId: 'w', quantity: 2, wallId: 'w1' },
];
assert.equal(groupCartRows(items).length, 3);
assert.match(read('src/context/CartContext.jsx'), /const lineCount = groupCartRows\(items\)\.length/);
const header = read('src/components/storefront/StorefrontHeader.jsx');
assert.match(header, /lineCount > 99 \? '99\+' : lineCount/);
ok('cart badge shows entries (2 black + 1 blue = 2, a wall = 1), not pieces');

// 6. the confirmation stays
assert.match(read('src/pages/storefront/ProductPage.jsx'), /data-in-cart-note/);
assert.match(read('src/components/storefront/AddedToast.jsx'), /seconds = 8/);
ok('a lasting "Added to cart - View cart" line under the buy button; the note lasts 8 s');

// 11. price bar
const page = read('src/pages/storefront/ProductPage.jsx');
assert.match(page, /mixOn && qty === 0\s*\? t\('storefront\.priceFrom'/);
ok('phone price bar shows "From X" (never 0) before colours are chosen');

// 7 + 8. Arabic
assert.equal(fixArabicCounts('أضف 2 قطع أخرى'), 'أضف قطعتين أخريين');
assert.equal(fixArabicCounts('أضف 3 قطع أخرى'), 'أضف 3 قطع أخرى');
assert.equal(fixArabicCounts('أضف 1 قطع أخرى'), 'أضف قطعة واحدة أخرى');
assert.equal(ar.trust.returns, ar.policies.returns);
assert.equal(ar.policies.returns, 'الاسترجاع والاستبدال');
ok('Arabic dual agrees (قطعتين أخريين); one wording order for returns everywhere');

// 9. honeypot
const co = read('src/pages/storefront/Checkout.jsx');
assert.match(co, /<label aria-hidden="true">/); assert.match(co, /name="website"\s+aria-hidden="true"\s+tabIndex=\{-1\}/);
ok('anti-bot box is hidden from screen readers and the keyboard');

// 10. receipt: floor + apartment
const saved2 = { orderNumberLabel: 'BYND-1', customer: { name: 'A', phone: '010', address: 'St 1', floor: '3', apartment: '12' }, items: [], statusHistory: [] };
const rc = buildReceipt(saved2);
assert.equal(rc.customer.floor, '3'); assert.equal(rc.customer.apartment, '12');
const labels = receiptModel(rc, { t: (k) => k }).filter((r) => r.kind === 'pair').map((r) => r.label);
assert.ok(labels.includes('checkoutFields.floor') && labels.includes('checkoutFields.apartment'));
const dash = receiptModel(buildReceipt({ ...saved2, customer: { ...saved2.customer, floor: '-', apartment: '' } }), { t: (k) => k }).filter((r) => r.kind === 'pair').map((r) => r.label);
assert.ok(!dash.includes('checkoutFields.floor') && !dash.includes('checkoutFields.apartment'));
ok('receipt shows floor and apartment when given, nothing for "-" or empty');

// 2. keep-the-receipt note
assert.match(read('src/components/storefront/ReceiptCard.jsx'), /data-receipt-keep/);
assert.ok(en.receipt.keepNote && ar.receipt.keepNote);
ok('thank-you page tells the customer to save the receipt (no automatic message yet); buttons are bolder');
console.log('update70: all checks passed');
