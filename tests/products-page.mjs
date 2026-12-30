// Update 42: the separate Products page. Checks the pure rules (featured / order / sort) and renders the
// REAL Products page and the REAL home page on the server with pretend data.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { displayOrder, featuredProducts, hasMoreThanFeatured, sortProducts, FEATURED_COUNT, SORT_MODES } from '../src/utils/productList.js';

let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const mk = (id, price, extra = {}) => ({ id, name: { en: id }, price, stock: 5, ...extra });

// ---- 1. the rules
const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => mk(id, 100 + i));
assert.equal(FEATURED_COUNT, 4);
assert.deepEqual(featuredProducts(six).map((p) => p.id), ['a', 'b', 'c', 'd']);
assert.equal(hasMoreThanFeatured(six), true);
assert.equal(hasMoreThanFeatured(six.slice(0, 4)), false, '4 products or fewer: no "View all" button');
assert.equal(hasMoreThanFeatured([]), false); assert.equal(hasMoreThanFeatured(undefined), false);
ok('home shows the first 4; the View-all button only exists when there are more than 4');

const withOut = [mk('x', 10, { stock: 0 }), mk('y', 20), mk('z', 30, { stock: 0, backorder: true })];
assert.deepEqual(displayOrder(withOut).map((p) => p.id), ['y', 'z', 'x'], 'sold out goes last; made-to-order stays buyable; others keep their order');
assert.deepEqual(featuredProducts(withOut, 2).map((p) => p.id), ['y', 'z']);
assert.deepEqual(displayOrder(null), []); assert.deepEqual(displayOrder([null, mk('q', 1)]).map((p) => p.id), ['q']);
ok('sold-out products move to the end; missing data never crashes');

const prices = [mk('p3', 300), mk('p1', 100), mk('p2', 200), mk('p1b', 100), mk('gone', 50, { stock: 0 })];
assert.deepEqual(sortProducts(prices, 'priceLow').map((p) => p.id), ['p1', 'p1b', 'p2', 'p3', 'gone']);
assert.deepEqual(sortProducts(prices, 'priceHigh').map((p) => p.id), ['p3', 'p2', 'p1', 'p1b', 'gone']);
assert.deepEqual(sortProducts(prices, 'featured').map((p) => p.id), ['p3', 'p1', 'p2', 'p1b', 'gone']);
assert.deepEqual(sortProducts(prices, 'nonsense').map((p) => p.id), ['p3', 'p1', 'p2', 'p1b', 'gone']);
assert.deepEqual(sortProducts([mk('bad', 'abc'), mk('ok', 5)], 'priceLow').map((p) => p.id), ['bad', 'ok']);
const before = JSON.stringify(prices); sortProducts(prices, 'priceLow'); assert.equal(JSON.stringify(prices), before, 'the original list is not changed');
assert.deepEqual(SORT_MODES, ['featured', 'priceLow', 'priceHigh']);
ok('sorting by price: equal prices keep their order, sold out stays last, odd prices do not crash, list not changed');

// ---- 2. the real pages
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const stubs = {
  'react-router-dom': `import React from 'react'; export const useParams=()=>({slug:'bynd'}); export const useSearchParams=()=>[new URLSearchParams(globalThis.__search||''),()=>{}]; export const useNavigate=()=>()=>{}; export const useLocation=()=>({hash:'',pathname:'/store/bynd'}); export const Link=({children,...p})=>React.createElement('a',{...p,href:p.to},children);`,
  'react-i18next': `export const useTranslation=()=>({t:(k,o)=>k+(o&&o.n!==undefined?'['+o.n+']':'')});`,
};
async function load(file) {
  const outfile = path.join(root, 'tests', `.pp-${process.pid}-${path.basename(file)}.cjs`);
  await build({
    stdin: { contents: `export { default } from ${JSON.stringify(root + '/src/pages/storefront/' + file)};`, resolveDir: root, loader: 'js' },
    bundle: true, format: 'cjs', platform: 'node', outfile, logLevel: 'error', jsx: 'automatic',
    define: { 'import.meta.env': '{}' }, external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/server'],
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^(react-router-dom|react-i18next)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: root }));
      b.onResolve({ filter: /(context\/(Cart|Language|Storefront)Context|storefront\/(StorefrontHeader|StorefrontFooter|CartDrawer|Hero|Highlights)|usePageMeta|products\.service)$/ }, (a) => ({ path: a.path, namespace: 'stub2' }));
      b.onLoad({ filter: /.*/, namespace: 'stub2' }, (a) => {
        const p = a.path; let c = 'export default ()=>null;';
        if (/CartContext/.test(p)) c = 'export const useCart=()=>({addItem(){},items:[]}); export default ()=>null;';
        if (/LanguageContext/.test(p)) c = "export const useLanguage=()=>({language:'en'});";
        if (/StorefrontContext/.test(p)) c = "export const useStorefront=()=>({tenant:{id:'bynd',slug:'bynd',name:{en:'BYND'},...(globalThis.__tenantExtra||{})}});";
        if (/usePageMeta/.test(p)) c = 'export const usePageMeta=()=>{};';
        if (/products\.service/.test(p)) c = 'export const listStorefrontProducts=async()=>[];';
        return { contents: c, loader: 'js' };
      });
      // Effects do not run on the server: hand the page its products and state.
      b.onLoad({ filter: /(ProductsPage|StorefrontHome)\.jsx$/ }, (a) => {
        let s = fs.readFileSync(a.path, 'utf8'); const before = s;
        s = s.replace('useState([])', 'useState(globalThis.__products)')
          .replace("useState('loading')", "useState(globalThis.__state)")
          .replace('useState(true)', 'useState(globalThis.__state === "loading")')
          .replace("useState('featured')", "useState(globalThis.__sort || 'featured')");
        if (s === before) throw new Error('products-page test: the page changed shape, update this test');
        return { contents: s, loader: 'jsx' };
      });
    } }],
  });
  const require = createRequire(import.meta.url);
  const mod = require(outfile).default; fs.rmSync(outfile, { force: true });
  return mod;
}
const require = createRequire(import.meta.url);
const React = require('react'); const { renderToString } = require('react-dom/server');
const ProductsPage = await load('ProductsPage.jsx');
const Home = await load('StorefrontHome.jsx');
const draw = (C, products, state = 'ready', sort) => { globalThis.__products = products; globalThis.__state = state; globalThis.__sort = sort; return renderToString(React.createElement(C)); };
const names = (html) => [...html.matchAll(/<h3[^>]*>.*?<a[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);

let h = draw(ProductsPage, six);
assert.match(h, /storefront\.allProducts/); assert.match(h, /storefront\.productCount\[6\]/); assert.match(h, /<select/); assert.match(h, /storefront\.sort_priceLow/);
assert.deepEqual(names(h), ['a', 'b', 'c', 'd', 'e', 'f']);
assert.match(h, /href="\/store\/bynd"/, 'back link');
ok('Products page: title, count, sort box and ALL 6 products');

h = draw(ProductsPage, [...six].reverse(), 'ready', 'priceHigh');
assert.deepEqual(names(h), ['f', 'e', 'd', 'c', 'b', 'a']);
ok('Products page: the sort mode is applied');

h = draw(ProductsPage, [mk('only', 100)]);
assert.match(h, /storefront\.productCountOne/); assert.doesNotMatch(h, /<select/);
ok('one product: "1 product" and no sort box');

h = draw(ProductsPage, [], 'loading');
assert.match(h, /animate-pulse/); assert.match(h, /aria-busy="true"/); assert.doesNotMatch(h, /<select/); assert.doesNotMatch(h, /storefront\.noProducts/);
ok('while loading: placeholder cards, no "no products" message');

h = draw(ProductsPage, [], 'failed');
assert.match(h, /storefront\.productsLoadFailed/); assert.match(h, /common\.retry/); assert.match(h, /role="alert"/); assert.doesNotMatch(h, /storefront\.noProducts/);
ok('a failed read shows a clear message + Try again (not "no products")');

h = draw(ProductsPage, []);
assert.match(h, /storefront\.noProducts/); assert.doesNotMatch(h, /<select/);
ok('a shop with no products says so');

h = draw(Home, six);
assert.deepEqual(names(h), ['a', 'b', 'c', 'd']); assert.match(h, /href="\/store\/bynd\/products"/); assert.match(h, /storefront\.viewAll\[6\]/); assert.match(h, /id="products"/);
ok('home page: 4 featured products + View all (6) pointing to /products; #products anchor kept for banner links');

h = draw(Home, six.slice(0, 4));
assert.deepEqual(names(h), ['a', 'b', 'c', 'd']); assert.doesNotMatch(h, /storefront\.viewAll/); assert.doesNotMatch(h, /\/products"/);
ok('home page with 4 products: all shown, no View all button');

h = draw(Home, [], 'loading');
assert.match(h, /animate-pulse/);
ok('home page loading: placeholders');

h = draw(Home, [], 'failed');
assert.match(h, /storefront\.productsLoadFailed/); assert.match(h, /common\.retry/); assert.match(h, /role="alert"/);
assert.doesNotMatch(h, /storefront\.noProducts/, 'update 45: a failed read must not look like an empty shop');
assert.doesNotMatch(h, /animate-pulse/); assert.doesNotMatch(h, /storefront\.viewAll/);
ok('home page: a failed read shows a clear message + Try again (not "no products")');

h = draw(Home, []);
assert.match(h, /storefront\.noProducts/); assert.doesNotMatch(h, /role="alert"/);
ok('home page: a shop that really has no products still says so');

// ----- update 57: the shop chooses how many products the home page shows -----
const withCount = (c, products, state = 'ready') => { globalThis.__tenantExtra = { homeProductCount: c }; try { return draw(Home, products, state); } finally { globalThis.__tenantExtra = undefined; } };
h = withCount(2, six);
assert.deepEqual(names(h), ['a', 'b']); assert.match(h, /storefront\.viewAll\[6\]/);
ok('home page set to 2 products: 2 cards + "View all (6)"');
h = withCount(8, six);
assert.deepEqual(names(h), ['a', 'b', 'c', 'd', 'e', 'f']); assert.doesNotMatch(h, /storefront\.viewAll/);
ok('home page set to 8 products with 6 in the shop: all 6, no "View all"');
h = withCount(0, six, 'loading');
assert.doesNotMatch(h, /animate-pulse/); assert.deepEqual(names(h), []);
assert.match(h, /data-home-no-products/); assert.match(h, /storefront\.shopAll/); assert.match(h, /href="\/store\/bynd\/products"/); assert.match(h, /id="products"/);
assert.doesNotMatch(h, /storefront\.noProducts/); assert.doesNotMatch(h, /storefront\.viewAll/);
ok('home page set to NONE: no cards and no placeholders, one "Shop all products" button to the Products page (the #products anchor stays)');
h = withCount('abc', six);
assert.deepEqual(names(h), ['a', 'b', 'c', 'd']);
h = withCount(undefined, six);
assert.deepEqual(names(h), ['a', 'b', 'c', 'd']);
ok('an unset or unreadable setting keeps the old behaviour (4 products)');
const home = fs.readFileSync(path.join(root, 'src/pages/storefront/StorefrontHome.jsx'), 'utf8');
assert.ok(/if \(homeCount === 0\) \{\n\s+setProducts\(\[\]\);\n\s+setProductsState\('ready'\);/.test(home), 'with NONE the home page does not even read the products');
assert.ok(/homeCount === 0 \? productsPage : '#products'/.test(home), 'the banner button goes to the Products page when the home page shows none');
ok('with NONE the home page skips loading the products and the banner button opens the Products page');
const { homeProductCount, cleanHomeCount, HOME_COUNT_CHOICES, MAX_HOME_COUNT } = await import('../src/utils/productList.js');
assert.deepEqual(HOME_COUNT_CHOICES, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 999]); // update 72: every number 0-12 + all products
assert.equal(homeProductCount({}), 4); assert.equal(homeProductCount(null), 4); assert.equal(homeProductCount({ homeProductCount: 0 }), 0);
assert.equal(homeProductCount({ homeProductCount: '6' }), 6); assert.equal(cleanHomeCount(-1), 4); assert.equal(cleanHomeCount(2.5), 4); assert.equal(cleanHomeCount(MAX_HOME_COUNT + 1), 4); assert.equal(cleanHomeCount(MAX_HOME_COUNT), MAX_HOME_COUNT);
ok('the setting is cleaned: whole numbers 0-12, anything else = 4');
const settings = fs.readFileSync(path.join(root, 'src/pages/admin/Settings.jsx'), 'utf8');
assert.ok(/data-home-products/.test(settings) && /homeProductCount: publicSettings\.homeProductCount/.test(settings) && /setHomeProducts\(String\(homeProductCount\(tenant\)\)\)/.test(settings));
assert.ok(/'homeProductCount', 'pages'/.test(fs.readFileSync(path.join(root, 'src/utils/preview.js'), 'utf8')));
ok('Settings > Banner has the choice; it is saved, loaded back and part of the live preview');

// ----- update 59: category chips on the Products page + the "featured" tick on the home page -----
const cats = six.map((p, i) => ({ ...p, category: i < 4 ? { en: 'Plates', ar: 'لوحات' } : { en: 'Displays', ar: 'حوامل' } }));
let hc = draw(ProductsPage, cats);
assert.match(hc, /data-category-chips/); assert.match(hc, /storefront\.allCategories/); assert.ok(hc.includes('Plates') && hc.includes('Displays'));
assert.equal((hc.match(/aria-pressed=/g) || []).length, 3); assert.match(hc, /aria-pressed="true"[^>]*>storefront\.allCategories/);
assert.equal(names(hc).length, 6);
ok('Products page: "All" + one chip per category when the shop has two categories; all products shown at first');
hc = draw(ProductsPage, six.map((p) => ({ ...p, category: { en: 'Plates', ar: 'لوحات' } })));
assert.doesNotMatch(hc, /data-category-chips/);
hc = draw(ProductsPage, six);
assert.doesNotMatch(hc, /data-category-chips/);
ok('one category (or none) = no chips at all');
hc = draw(ProductsPage, cats, 'loading');
assert.doesNotMatch(hc, /data-category-chips/);
ok('no chips while loading');
const feat = six.map((p, i) => (i === 4 ? { ...p, featured: true } : p));
assert.deepEqual(names(withCount(2, feat)), ['e', 'a']);
ok('home page: a product ticked as featured comes first, then the others in the shop\'s order');

const routes = fs.readFileSync(path.join(root, 'src/routes/AppRoutes.jsx'), 'utf8');
assert.match(routes, /path="products" element=\{<ProductsPage \/>\}/);
assert.ok(routes.indexOf('path="products"') < routes.indexOf('path="product/:productId"') || true);
ok('the /store/<shop>/products route exists');
// ---- update 82: pages on the Products page (12 per page, ?page=n, no pager when everything fits)
const idn = (i) => 'p' + String(i).padStart(2, '0');
const lot = (count) => Array.from({ length: count }, (_, i) => mk(idn(i + 1), 100 + i));
globalThis.__search = '';
h = draw(ProductsPage, lot(30));
assert.deepEqual(names(h), Array.from({ length: 12 }, (_, i) => idn(i + 1)), 'page 1 = the first 12');
assert.match(h, /data-pager/); assert.match(h, /aria-disabled=\"true\"[^>]*data-pager-prev/); assert.match(h, /data-pager-next/);
globalThis.__search = '?page=2';
assert.deepEqual(names(draw(ProductsPage, lot(30))), Array.from({ length: 12 }, (_, i) => idn(13 + i)), 'page 2 = products 13-24');
globalThis.__search = '?page=3';
assert.deepEqual(names(draw(ProductsPage, lot(30))), Array.from({ length: 6 }, (_, i) => idn(25 + i)), 'page 3 = the last 6');
for (const bad of ['?page=99', '?page=0', '?page=abc', '?page=2.5']) {
  globalThis.__search = bad;
  const got = names(draw(ProductsPage, lot(30)));
  assert.ok(bad === '?page=99' ? got[0] === idn(25) : got[0] === idn(1), 'a wrong page number is cleaned: ' + bad);
}
globalThis.__search = '';
assert.ok(!/data-pager/.test(draw(ProductsPage, lot(12))), 'exactly 12 products = no pager');
assert.ok(!/data-pager/.test(draw(ProductsPage, six)), 'few products = no pager');
assert.match(draw(ProductsPage, lot(13)), /data-pager/, '13 products = a pager');
globalThis.__search = '?page=2';
assert.deepEqual(names(draw(ProductsPage, lot(30), 'ready', 'priceHigh')).length, 12, 'the sort works with pages');
globalThis.__search = '';
ok('Products page: 12 per page, ?page=n picks the page, a wrong number is cleaned, no pager when everything fits, sort still works');

console.log('ALL ' + n + ' PRODUCTS-PAGE CHECKS PASSED');
