// Update 71: /cart no longer blank, a real "page not found" with its own tab title, Settings shows "Never"
// for Floor / Apartment, and the min / max help says they count all colours together.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));

const routes = read('src/routes/AppRoutes.jsx');
assert.match(routes, /path="cart" element=\{<CartLink \/>\}/);
assert.match(routes, /<Navigate to=\{shopPath\(slug, ''\)\} replace \/>/);
assert.match(routes, /path="\*" element=\{<NotFoundPage \/>\}/);
assert.ok(routes.indexOf('path="cart"') < routes.indexOf('path="*"'), 'the catch-all is last in the shop routes');
ok('/cart goes to the shop (single-shop and /store/<shop> modes share the same list); any other unknown address gets the not-found page');

const nf = read('src/pages/storefront/NotFoundPage.jsx');
assert.match(nf, /usePageMeta\(`\$\{t\('storefront\.notFoundTitle'\)\} — \$\{shopName\}`/);
assert.match(nf, /StorefrontHeader/); assert.match(nf, /shopPath\(slug, ''\)/);
assert.match(read('src/pages/storefront/PolicyPage.jsx'), /if \(!body\) return <NotFoundPage \/>;/); // update 74: the same page as any unknown address
assert.match(read('src/pages/storefront/StorefrontLayout.jsx'), /usePageMeta\(status === 'not-found'/);
assert.equal(en.storefront.notFoundTitle, 'Page not found'); assert.ok(ar.storefront.notFoundTitle);
ok('not-found pages set the tab title "Page not found — <shop>" (unknown address, unknown text page, unknown shop)');

const st = read('src/pages/admin/Settings.jsx');
assert.match(st, /NEVER_REQUIRED\.includes\(f\.key\)/); assert.match(st, /data-never-required/);
assert.equal(en.settingsPage.never, 'Never'); assert.ok(ar.settingsPage.never);
ok('Admin > Settings > Checkout shows "Never" instead of a tick for Floor and Apartment');

assert.match(en.products.limitsHelp, /ALL pieces of the product together/);
assert.match(ar.products.limitsHelp, /كل قطع المنتج معًا/);
ok('minimum / maximum help says they count every colour together (deliberate), English and Arabic');
console.log('update71: all checks passed');
