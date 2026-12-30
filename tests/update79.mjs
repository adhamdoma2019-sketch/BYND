// Update 79: the owner's eight points (Title Case, no number spinners, one-line headline, banner buttons, Products page order,
// small menu, no delivery line on the product page, "Add-ons").
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleCase, titleCaseResources } from '../src/utils/titleCase.js';
import { listOrderOf, byListOrder, sortProducts } from '../src/utils/productList.js';
import { trustItems } from '../src/utils/trust.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));

// 1. Title Case on fixed text only
assert.equal(titleCase('Added to cart'), 'Added to Cart');
assert.equal(titleCase('{{n}} pieces for {{price}}'), '{{n}} Pieces for {{price}}');
assert.equal(titleCase('Please choose: {{field}}'), 'Please Choose: {{field}}');
assert.equal(titleCase('Add-ons'), 'Add-ons');
assert.equal(titleCase('from 5 km (optional)'), 'From 5 km (Optional)');
assert.equal(titleCase('See https://x.com/a or name@x.com'), 'See https://x.com/a or name@x.com');
assert.equal(titleCase('Works with iPhone'), 'Works with iPhone');
assert.equal(titleCase('Don\'t stop'), 'Don\'t Stop');
assert.equal(titleCase('e.g. a name'), 'e.g. a Name');
assert.deepEqual(titleCaseResources({ a: 'one two', b: { c: ['x y'] }, n: 5 }), { a: 'One Two', b: { c: ['X Y'] }, n: 5 });
// every English text keeps exactly the same {{placeholders}} after the change
const ph = (s) => (s.match(/\{\{[^}]*\}\}/g) || []).join('|');
const flat = (d, o = []) => { for (const v of Object.values(d)) typeof v === 'string' ? o.push(v) : flat(v, o); return o; };
for (const s of flat(en)) assert.equal(ph(titleCase(s)), ph(s), s);
// owner text never goes through it: the wiring is on the English TEMPLATES, before values are put in
const i18n = read('src/i18n/i18n.js');
assert.match(i18n, /en: \{ translation: titleCaseResources\(en\) \}/); assert.match(i18n, /ar: \{ translation: ar \}/);
ok('fixed English texts are Title Case (placeholders, links, hyphen words, units kept); Arabic and owner text untouched');

// 2. no spinners
const css = read('src/index.css');
assert.match(css, /input\[type='number'\]\s*\{[^}]*appearance: textfield/); assert.match(css, /::-webkit-inner-spin-button/); assert.match(css, /::-webkit-outer-spin-button/);
ok('number boxes have no up / down arrows anywhere (one global rule)');

// 3. one-line headline
const fit = read('src/components/storefront/FitHeadline.jsx');
assert.match(fit, /whitespace-nowrap/); assert.match(fit, /ResizeObserver/); assert.match(fit, /document\.fonts/); assert.match(fit, /replace\(\/\\s\*\\n\+\\s\*\/g, ' '\)/);
assert.match(read('src/components/storefront/Hero.jsx'), /<FitHeadline/);
assert.ok(en.settingsPage.headLinesHelp.includes('one line') && ar.settingsPage.headLinesHelp.includes('سطر واحد'));
ok('banner headline: one line at every width, shrinks to fit, typed line break = space; the Admin help says so');

// 4. banner button on every slide with button text
const hero = read('src/components/storefront/Hero.jsx');
assert.match(hero, /slide\.ctaLabel && active/); assert.ok(!/slide\.headline && active/.test(hero));
ok('every slide that has button text shows its button');

// 5. Products page order number
const P = (id, extra = {}) => ({ id, name: { en: id }, price: 100, stock: 5, isActive: true, ...extra });
assert.equal(listOrderOf({ listOrder: 3 }), 3); for (const bad of [0, -1, 1.5, 1000, 'x', null]) assert.equal(listOrderOf({ listOrder: bad }), 0);
const ids = (l) => l.map((p) => p.id).join(',');
assert.equal(ids(sortProducts([P('a'), P('b'), P('c')])), 'a,b,c', 'no numbers = as before');
assert.equal(ids(sortProducts([P('a'), P('b', { listOrder: 2 }), P('c', { listOrder: 1 }), P('d', { stock: 0, listOrder: 1 }), P('e')])), 'c,b,a,e,d');
assert.equal(ids(byListOrder([P('x'), P('y', { listOrder: 5 })])), 'y,x');
assert.equal(ids(sortProducts([P('a', { price: 300, listOrder: 9 }), P('b', { price: 100 })], 'priceLow')), 'b,a', 'the price sorts ignore the number');
assert.match(read('src/utils/productForm.js'), /listOrder: \(\(\) => \{/);
const pg = read('src/pages/admin/Products.jsx'); assert.match(pg, /data-list-order\b/); assert.match(pg, /data-list-order-badge/); assert.match(pg, /listOrder: p\.listOrder > 0/);
for (const k of ['listOrderLabel', 'listOrderHelp', 'listOrderBadge']) { assert.ok(en.products[k] && ar.products[k], k); }
const home = read('src/utils/productList.js'); assert.ok(!/featuredProducts[\s\S]{0,400}byListOrder/.test(home), 'the home page does not use the list number');
ok('Products page order number: numbered first, the others in list order, sold-out last; the price sorts and the home page ignore it; the form and the list show it');

// 6. the menu
// (drawn in menu-and-typing.mjs: exactly Home, Products, Track my order)
const menu = read('src/components/storefront/StorefrontMenu.jsx');
assert.ok(!/policies\.|menu\.chat|menu\.info|availablePolicyPages/.test(menu));
assert.match(read('src/components/storefront/StorefrontFooter.jsx'), /availablePolicyPages\(tenant, language\)/);
ok('menu = Home, Products, Track my order; About us and the other small links stay in the footer');

// 7. no delivery line
assert.deepEqual(trustItems({ shipping: { zones: [{ price: 70 }] } }, { hasReturns: true, hasWhatsapp: true }).map((i) => i.id), ['cash', 'returns', 'whatsapp']);
assert.ok(!/trust\.fee/.test(read('src/components/storefront/TrustStrip.jsx')));
ok('the product page no longer shows "Delivery from ..."');

// 8. Add-ons
assert.equal(en.storefront.related, 'Add-ons'); assert.equal(ar.storefront.related, 'الإضافات');
assert.ok(!JSON.stringify(en).includes('Extensions and accessories'));
ok('linked products section is called "Add-ons"');
console.log('update79: all checks passed');
