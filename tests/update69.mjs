// Update 69 (owner request): 'colour quantities' = a - / + counter for every colour, one Add to cart for all of them.
// Renders the REAL shop product page (on the server, with pretend data) and checks what a customer would see.
// This catches mistakes that unit tests of the pure rules cannot, such as a page using a value before it exists.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outfile = path.join(root, 'tests', `.page69-${process.pid}.cjs`);

const stubs = {
  'react-router-dom': `import React from 'react'; export const useParams=()=>({slug:'bynd',productId:'p1'}); export const useNavigate=()=>()=>{}; export const Link=({children,...p})=>React.createElement('a',p,children);`,
  'react-i18next': `export const useTranslation=()=>({t:(k,o)=>k+(o&&o.n!==undefined?'['+o.n+']':'')});`,
};
await build({
  stdin: { contents: `export { default } from ${JSON.stringify(root + '/src/pages/storefront/ProductPage.jsx')};`, resolveDir: root, loader: 'js' },
  bundle: true, format: 'cjs', platform: 'node', outfile, logLevel: 'error', jsx: 'automatic',
  define: { 'import.meta.env': '{}' }, external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/server'],
  plugins: [{ name: 'stubs', setup(b) {
    b.onResolve({ filter: /^(react-router-dom|react-i18next)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: root }));
    b.onResolve({ filter: /(context\/(Cart|Language|Storefront)Context|storefront\/(StorefrontHeader|StorefrontFooter|CartDrawer)|usePageMeta|products\.service)$/ }, (a) => ({ path: a.path, namespace: 'stub2' }));
    b.onLoad({ filter: /.*/, namespace: 'stub2' }, (a) => {
      const p = a.path;
      let c = 'export default ()=>null;';
      if (/CartContext/.test(p)) c = 'export const useCart=()=>({addItem(){},items:[]}); export default ()=>null;';
      if (/LanguageContext/.test(p)) c = "export const useLanguage=()=>({language:'en'});";
      if (/StorefrontContext/.test(p)) c = "export const useStorefront=()=>({tenant:{id:'bynd',slug:'bynd',name:{en:'BYND'}}});";
      if (/usePageMeta/.test(p)) c = 'export const usePageMeta=()=>{};';
      if (/products\.service/.test(p)) c = 'export const getProduct=async()=>null; export const listStorefrontProducts=async()=>[];';
      return { contents: c, loader: 'js' };
    });
    // Effects do not run on the server, so the page is handed an already-loaded product and choices.
    b.onLoad({ filter: /ProductPage\.jsx$/ }, (a) => {
      let s = fs.readFileSync(a.path, 'utf8');
      const before = s;
      s = s.replace('useState(null);\n  const [status', 'useState(globalThis.__product);\n  const [status')
        .replace("useState('loading')", "useState('found')")
        .replace('const [selections, setSelections] = useState({})', 'const [selections, setSelections] = useState(globalThis.__sel || {})');
      if (s === before) throw new Error('product-page test: the page changed shape, update this test');
      return { contents: s, loader: 'jsx' };
    });
  } }],
});
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToString } = require('react-dom/server');
const Page = require(outfile).default;
fs.rmSync(outfile, { force: true });


const helpers = path.join(root, 'tests', `.h69-${process.pid}.cjs`);
await build({
  stdin: { contents: `export { productFields } from ${JSON.stringify(root + '/src/utils/productForm.js')}; export { wallLines, wallColorOption } from ${JSON.stringify(root + '/src/utils/wallColors.js')};`, resolveDir: root, loader: 'js' },
  bundle: true, format: 'cjs', platform: 'node', outfile: helpers, logLevel: 'error', define: { 'import.meta.env': '{}' },
});
const { productFields, wallLines, wallColorOption } = require(helpers);
fs.rmSync(helpers, { force: true });

let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const col = { id: 'col', type: 'color', label: { en: 'Colour' }, required: true, values: [
  { id: 'black', label: { en: 'Black' }, color: '#222222' }, { id: 'blue', label: { en: 'Blue' }, color: '#2f5fd0', priceDelta: 20 } ] };
const size = { id: 'sz', type: 'choice', label: { en: 'Size' }, required: true, values: [{ id: 's', label: { en: 'S' } }, { id: 'm', label: { en: 'M' } }] };
const product = { id: 'p1', tenantId: 'bynd', isActive: true, deleted: false, name: { en: 'Hexagon' }, price: 200, stock: 0, isPreorder: true,
  options: [col], colourQuantities: true };
const view = (p, sel = {}) => { globalThis.__product = p; globalThis.__sel = sel; return renderToString(React.createElement(Page)); };

// 1. the page: a counter per colour, no quantity box, no wall, the colour list is not shown twice
let html = view(product);
assert.match(html, /data-colour-quantities/);
assert.equal((html.match(/data-colour-row/g) || []).length, 2);
assert.match(html, /mix\.title/); assert.match(html, /mix\.empty/);
assert.doesNotMatch(html, /aria-label="storefront\.quantity"/, 'the single quantity box is gone');
assert.doesNotMatch(html, /role="radiogroup"/, 'the colour list is not drawn a second time');
assert.doesNotMatch(html, /wall-paint|data-wall/);
ok('a product with colour quantities shows one row per colour (and no single quantity box, no second colour list)');

// 2. the same product without the switch is exactly as before
html = view({ ...product, colourQuantities: false });
assert.doesNotMatch(html, /data-colour-quantities/); assert.match(html, /aria-label="storefront\.quantity"/); assert.match(html, /role="radiogroup"/);
ok('without the switch the page is unchanged (quantity box + colour list)');

// 3. the wall designer wins, and a product with no colour list keeps the normal quantity box
assert.doesNotMatch(view({ ...product, wallDesigner: true }), /data-colour-quantities/);
assert.doesNotMatch(view({ ...product, options: [size] }), /data-colour-quantities/);
assert.match(view({ ...product, options: [size] }), /aria-label="storefront\.quantity"/);
ok('wall designer on = no counters; no colour list = normal quantity box');

// 4. stock per colour: a sold-out colour cannot be raised, the other can; made to order can
const counted = { ...product, isPreorder: false, stock: 2, countedOptions: ['col'], optionStock: { 'col.black': 2, 'col.blue': 0 } };
html = view(counted);
const rows = html.split('data-colour-row').slice(1);
assert.equal(rows.length, 2);
assert.doesNotMatch(rows[0], /line-through/); assert.match(rows[1], /line-through/); assert.match(rows[1], /storefront\.soldOutShort/);
assert.match(rows[1], /aria-label="mix\.add"[^>]*>|disabled=""[^>]*aria-label="mix\.add"|aria-label="mix\.add"/);
assert.match(rows[1].match(/<button[^>]*mix\.add[^>]*>/)[0], /disabled=""/);
assert.doesNotMatch(rows[0].match(/<button[^>]*mix\.add[^>]*>/)[0], /disabled=""/);
html = view({ ...counted, backorder: true });
assert.doesNotMatch(html.split('data-colour-row')[2], /line-through/);
ok('counted stock: a sold-out colour is crossed out and its + is off; stock first then made to order keeps it open');

// 5. the price of a mix: the offer "3 for 500" is counted per colour, extras per piece, exactly
const pk = { ...product, packageQty: 3, packagePrice: 500, tierGroupOption: 'col' };
const cells = [...Array(2).fill({ c: 'black' }), ...Array(3).fill({ c: 'blue' })];
let w = wallLines({ product: pk, selections: {}, cells, cartItems: [], colorOpt: wallColorOption(pk) });
assert.equal(w.lines.length, 2);
assert.deepEqual(w.lines.map((l) => [l.colorId, l.quantity]), [['black', 2], ['blue', 3]]);
assert.equal(w.lines[0].lineTotal, 400); assert.equal(w.lines[1].lineTotal, 560); // 500 + 3 x 20 extra
assert.equal(w.subtotal, 960);
ok('2 black + 3 blue: the same-colour package and the colour extra add up exactly (400 + 560)');

// 6. saving: the switch is kept, but never together with the wall designer
assert.equal(productFields({ nameEn: 'x', price: '200', isPreorder: true, options: [], colourQuantities: true }).colourQuantities, true);
assert.equal(productFields({ nameEn: 'x', price: '200', isPreorder: true, options: [], colourQuantities: true, wallDesigner: true }).colourQuantities, false);
assert.equal(productFields({ nameEn: 'x', price: '200', isPreorder: true, options: [] }).colourQuantities, false);
ok('the product record keeps the switch, drops it when the wall designer is on, and defaults to off');

// 7. the cart lines of a mix are plain lines (no wall id, no wall picture): the server needs nothing new
const page = fs.readFileSync(path.join(root, 'src/pages/storefront/ProductPage.jsx'), 'utf8');
assert.match(page, /const wallId = mixOn \? '' :/); assert.match(page, /wallCells: !mixOn && idx === 0/);
const pv = fs.readFileSync(path.join(root, 'src/utils/preview.js'), 'utf8');
assert.match(pv, /'colourQuantities'/);
ok('mix lines carry no wall id; the live product preview carries the switch');
console.log('update69: all checks passed');
