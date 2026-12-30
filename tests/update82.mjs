// Update 82: header tabs on wide screens, whole product card is the link, calm hover, pages on the Products page,
// admin dead space, dashboard cards that filter the orders.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS_PER_PAGE, cleanPageNumber, paginate, pagerItems } from '../src/utils/productList.js';
import { STATUS_FILTERS, filterOrders } from '../src/utils/statusFilter.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));

// 1 + 2. header tabs from lg up, menu button only below lg (the panel itself is unchanged)
const header = read('src/components/storefront/StorefrontHeader.jsx');
assert.match(header, /<nav className="ms-6 hidden items-center gap-1 lg:flex"/);
for (const k of ["t('menu.home')", "t('menu.products')", "t('track.footerLink')"]) assert.ok(header.includes(k), k);
assert.match(header, /aria-current=\{tab\.active \? 'page' : undefined\}/);
assert.ok(header.indexOf('<HeaderTabs tenant={tenant} />') < header.indexOf('<div className="flex shrink-0 items-center gap-1 sm:gap-3">'), 'tabs sit with the logo, before the controls');
const menu = read('src/components/storefront/StorefrontMenu.jsx');
assert.match(menu, /hover:border-brass lg:hidden"/);
assert.ok(menu.includes("t('menu.info')") && menu.includes("t('menu.chat')"), 'the panel keeps the Information section and WhatsApp');
ok('wide screens: Home / Products / Track My Order tabs next to the logo and no menu button; phones: the button and the whole panel as in update 81');

// 3. the whole card is one link
const card = read('src/components/storefront/ProductCard.jsx');
assert.match(card, /after:absolute after:inset-0/); assert.match(card, /data-card-link/);
assert.equal((card.match(/<Link/g) || []).length, 1, 'ONE link per card (the product name)');
assert.match(card, /aria-hidden="true">\s*\{product\.imageUrl/);
assert.match(card, /relative z-10 hover:bg-brass/); // the quick add button stays clickable above the overlay
assert.match(card, /needsPage = hasOptions\(product\) \|\| !buyable/);
ok('product card: the name is the one link and covers the whole card; the options button is a plain element; quick add stays a real button');

// 4. hover
const css = read('src/index.css');
assert.match(css, /\.product-card \{\s*transition: border-color 0\.5s ease-out, box-shadow 0\.5s ease-out;/);
assert.match(css, /\.product-card \.card-img \{\s*transition: transform 0\.5s ease-out;/);
assert.match(css, /@media \(hover: hover\) and \(pointer: fine\) \{\s*\.product-card:hover/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.product-card,\s*\.product-card \.card-img \{\s*transition: none;/);
assert.ok(!/group-hover:scale/.test(card), 'no hover scale on a touch screen');
ok('card hover: 0.5 s ease-out border / shadow / image scale, only where a pointer can hover, off with reduced motion');

// 5. pages
assert.equal(PRODUCTS_PER_PAGE, 12);
const lot = (c) => Array.from({ length: c }, (_, i) => i + 1);
assert.deepEqual(paginate(lot(30), 1), { items: lot(12), page: 1, pages: 3, total: 30 });
assert.deepEqual(paginate(lot(30), 3).items, [25, 26, 27, 28, 29, 30]);
assert.equal(paginate(lot(30), 99).page, 3); assert.equal(paginate(lot(30), 0).page, 1); assert.equal(paginate(lot(30), 'x').page, 1);
assert.equal(paginate(lot(12)).pages, 1); assert.equal(paginate(lot(13)).pages, 2); assert.equal(paginate([]).pages, 1);
assert.equal(cleanPageNumber('2'), 2); assert.equal(cleanPageNumber('2.5'), 1); assert.equal(cleanPageNumber(-4), 1);
assert.deepEqual(pagerItems(2, 3), [1, 2, 3]);
assert.deepEqual(pagerItems(5, 10), [1, 'gap', 4, 5, 6, 'gap', 10]);
assert.deepEqual(pagerItems(1, 10), [1, 2, 3, 4, 'gap', 10]);
assert.deepEqual(pagerItems(10, 10), [1, 'gap', 7, 8, 9, 10]);
const pager = read('src/components/storefront/Pager.jsx');
assert.match(pager, /if \(!\(pages > 1\)\) return null;/); assert.match(pager, /aria-current=\{item === page/);
for (const k of ['label', 'prev', 'next', 'page']) assert.ok(en.pager[k] && ar.pager[k], 'pager.' + k);
ok('pages: 12 per page (one constant), the page cut, wrong numbers cleaned, pager numbers with gaps, no pager for one page');

// 6. admin dead space
const dash = read('src/pages/admin/Dashboard.jsx');
assert.ok(!/max-w-3xl/.test(dash) && /flex max-w-6xl flex-wrap/.test(dash) && /grow basis-56/.test(dash));
assert.ok(!/max-w-3xl/.test(read('src/pages/admin/Activity.jsx')) && !/max-w-4xl/.test(read('src/pages/admin/StockHistory.jsx')));
assert.match(read('src/pages/admin/Couriers.jsx'), /grid max-w-6xl gap-4 lg:grid-cols-2/);
assert.match(read('src/pages/admin/PnL.jsx'), /grid max-w-5xl items-start gap-4 lg:grid-cols-2/);
assert.match(read('src/pages/admin/Products.jsx'), /flex flex-col rounded-md border border-ink\/10 bg-white p-4/);
ok('admin: wide pages use the width (no max-w-3xl strips), card grids have no empty cells, cards in a row are equal height and line up');

// 7. dashboard filter
assert.deepEqual(Object.keys(STATUS_FILTERS), ['pending', 'inProgress', 'delivered', 'cancelled', 'returned']);
const at = (s, sec) => ({ id: s + sec, status: s, createdAt: { seconds: sec } });
const orders = [at('pending', 1), at('pending', 5), at('confirmed', 2), at('shipped', 3), at('delivered', 4), at('cancelled', 6), at('returned', 7), at('processing', 8)];
assert.deepEqual(filterOrders(orders, 'pending').list.map((o) => o.createdAt.seconds), [5, 1]);
assert.deepEqual(filterOrders(orders, 'cancelled').list.map((o) => o.status), ['cancelled']);
assert.deepEqual(filterOrders(orders, 'inProgress').list.map((o) => o.status), ['processing', 'shipped', 'confirmed']);
assert.equal(filterOrders(orders, 'delivered').total, 1);
assert.equal(filterOrders(orders, '').list.length, 0);
const many = Array.from({ length: 30 }, (_, i) => at('pending', i));
assert.equal(filterOrders(many, 'pending').list.length, 20); assert.equal(filterOrders(many, 'pending').total, 30);
const stats = read('src/components/admin/DashboardStats.jsx');
assert.match(stats, /aria-pressed=\{active\}/); assert.match(stats, /setStatusFilter\(\(now\) => \(now === key \? '' : key\)\)/);
assert.match(stats, /data-filter-on/); assert.match(stats, /data-filter-clear/); assert.match(stats, /ring-2 ring-brass/);
for (const k of ['filteredTitle', 'filterOn', 'filterClear', 'filterEmpty', 'showingOf']) assert.ok(en.stats[k] && ar.stats[k], 'stats.' + k);
ok('dashboard: the five cards filter the list (In progress = confirmed + processing + shipped), the active card clears it, the list says what is on');
console.log('update82: all checks passed');
