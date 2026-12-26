// Update 77: fixes from the AI agent's customer test (phase 1 + 2).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));

// 1. Arabic receipt shows the governorate in Arabic
const receipt = read('src/utils/receipt.js');
assert.match(receipt, /export function receiptAddress/);
assert.match(read('api/_lib/receipt.js'), /governorate: c\.governorate && typeof c\.governorate === 'object'/);
const { buildReceipt } = await import('../api/_lib/receipt.js');
const order = { orderNumberLabel: 'BYND-1', customer: { name: 'A', phone: '010', address: 'Test Street 1, 1, Test Area, Cairo', governorate: { key: 'cairo', en: 'Cairo', ar: 'القاهرة' } }, items: [], statusHistory: [] };
const rc = buildReceipt(order);
assert.deepEqual(rc.customer.governorate, { en: 'Cairo', ar: 'القاهرة' });
// the same function the receipt uses (loaded without the formatting imports)
const src = receipt.slice(receipt.indexOf('export function receiptAddress'), receipt.indexOf('export function receiptModel')).replace('export function', 'function');
const receiptAddress = new Function(`${src}; return receiptAddress;`)();
assert.equal(receiptAddress(rc.customer, 'ar'), 'Test Street 1, 1, Test Area, القاهرة');
assert.equal(receiptAddress(rc.customer, 'en'), 'Test Street 1, 1, Test Area, Cairo');
assert.equal(receiptAddress({ address: 'X, Y' }, 'ar'), 'X, Y', 'an old order without a governorate is shown as saved');
ok('Arabic receipt: the governorate is printed in Arabic, English receipt and old orders unchanged');

// 2. product-not-found tab title
assert.match(read('src/pages/storefront/ProductPage.jsx'), /status === 'not-found' \? `\$\{t\('storefront\.productNotFound'\)\} — \$\{shopName\}`/);
ok('an unknown product address has the tab title "Product not found — <shop>"');

// 3. promo link
const co = read('src/pages/storefront/Checkout.jsx');
assert.match(co, /onMouseDown=\{\(e\) => e\.preventDefault\(\)\}\s*onClick=\{\(\) => setPromoOpen\(true\)\}/);
assert.match(co, /inline-flex min-h-\[44px\] items-center text-sm text-ink-soft underline/);
ok('promo link: one tap opens it (the field being typed in keeps focus, so no layout shift eats the tap); 44 px tall');

// 4. every missing box at once
assert.match(co, /missing\.join\(language === 'ar' \? '، ' : ', '\)/);
assert.match(co, /if \(hasAreas && !zoneId\) missing\.push/);
ok('checkout names every empty compulsory box at once, governorate included');

// 5. total label
assert.match(read('src/components/storefront/ColourQuantities.jsx'), /t\(addsToCart \? 'mix\.adds' : 'mix\.total'/);
assert.match(read('src/pages/storefront/ProductPage.jsx'), /addsToCart=\{productCountInCart\(cartItems, product\.id\) > 0\}/);
assert.equal(en.mix.adds, 'Adds {{price}} to your cart'); assert.ok(ar.mix.adds.includes('{{price}}'));
ok('colour list: "Adds X to your cart" instead of "Total" when the cart already holds this product');

// 6. cart line price
const cd = read('src/components/storefront/CartDrawer.jsx');
assert.match(cd, /\{formatPrice\(lineAmount\(item\), language\)\}/);
assert.match(cd, /!\(item\.packageSize > 0\) && item\.quantity > 1/);
assert.ok(!/formatPrice\(item\.unitPrice, language\)\}\s*\n\s*\{item\.packageSize > 0/.test(cd));
ok('cart line shows what the LINE costs; "(200 each)" beside it when more than one and no package');

// 7. tap sizes
const footer = read('src/components/storefront/StorefrontFooter.jsx');
assert.ok((footer.match(/inline-flex min-h-\[44px\] items-center/g) || []).length >= 3);
assert.match(read('src/components/storefront/ProductGallery.jsx'), /flex h-11 w-11 items-center justify-center/);
ok('footer links and gallery dots are 44 px');
console.log('update77: all checks passed');
