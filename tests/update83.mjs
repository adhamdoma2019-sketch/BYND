// Update 83 / 84: every admin page uses the same content width (the page padding only) and no block ends short of it.
//
//  PART A (always runs): scans the page files as TEXT. Any max-width class is a failure unless it is on the allowlist
//  below; the failure names the file and the line.
//  PART B (runs where a browser is available): opens every admin page at 1440 and 1280 wide, measures the right edge of the
//  last block and prints a "page -> right edge" table. A page that ends short fails the test.
//    Part B needs puppeteer-core and @sparticuz/chromium. They are NOT project dependencies (the live build has no browser),
//    so Part B is skipped there. To run it: BROWSER_TOOLS=<a folder whose node_modules has both> node tests/update83.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const pagesDir = path.join(root, 'src/pages/admin');

// ===================================================================================== PART A: the text scan
// Files scanned: every file in src/pages/admin (Settings, Orders and Products included) plus the two components that lay a
// page out (the Dashboard body and the live preview column).
// Not scanned: the sign-in screens, which are narrow centred cards by design and have no content width.
const AUTH_SCREENS = new Set(['Login.jsx', 'Signup.jsx']);
const scanFiles = () => [
  ...fs.readdirSync(pagesDir).filter((f) => f.endsWith('.jsx') && !AUTH_SCREENS.has(f)).sort().map((f) => `src/pages/admin/${f}`),
  'src/components/admin/DashboardStats.jsx',
  'src/components/admin/PreviewPane.jsx',
];

// ALLOWLIST: a max-width is allowed only
//   - on a help paragraph (<p>): a sentence keeps a readable line length;
//   - on a Settings input / select / label: sm:max-w-xs or max-w-xs;
//   - in PreviewPane: the phone frame (max-w-[400px] column, max-w-[375px] frame).
export function isAllowed({ file, token, tag }) {
  if (tag === 'p') return true;
  if (file.endsWith('/Settings.jsx') && /^(sm:)?max-w-xs$/.test(token) && ['select', 'input', 'label', 'textarea'].includes(tag)) return true;
  if (file.endsWith('/PreviewPane.jsx') && /^max-w-\[(400|375)px\]$/.test(token)) return true;
  return false;
}

// Whitespace is collapsed first (so a className split over several lines is one string), and every character keeps the
// line it came from, so a failure can name the line.
export function normalise(src) {
  let text = ''; const lineOf = []; let line = 1; let space = false;
  for (const ch of src) {
    const here = line;
    if (ch === '\n') line += 1;
    if (/\s/.test(ch)) { if (!space) { text += ' '; lineOf.push(here); } space = true; } else { text += ch; lineOf.push(here); space = false; }
  }
  return { text, lineOf };
}

export function findViolations(file, src) {
  const { text, lineOf } = normalise(src);
  const out = [];
  const re = /[^\s"'`{}()]*max-w-[^\s"'`{}()]*/g;
  let m;
  while ((m = re.exec(text))) {
    const lt = text.lastIndexOf('<', m.index);
    const tag = (/^<([A-Za-z][\w.]*)/.exec(text.slice(lt)) || [])[1] || '?';
    const token = m[0];
    if (!isAllowed({ file, token, tag })) out.push(`${file}:${lineOf[m.index]}  ${token}  on <${tag}>`);
  }
  return out;
}

// the scanner itself: it must catch what it is meant to catch
assert.equal(findViolations('src/pages/admin/X.jsx', '<div className="flex\n   max-w-6xl gap-4">').length, 1, 'a class split over two lines is caught');
assert.match(findViolations('src/pages/admin/X.jsx', 'a\nb\n<div\n  className={`x\n   lg:max-w-3xl`}>')[0], /X\.jsx:5 /, 'the line number is right');
assert.equal(findViolations('src/pages/admin/X.jsx', '<div className="[&>*]:max-w-2xl">').length, 1, 'a variant prefix is caught');
assert.equal(findViolations('src/pages/admin/X.jsx', '<div className={`max-w-${size}`}>').length, 1, 'a built-up class is caught');
assert.equal(findViolations('src/pages/admin/X.jsx', '<p className="mt-1 max-w-xl text-sm">').length, 0, 'a help paragraph is allowed');
assert.equal(findViolations('src/pages/admin/X.jsx', '<div className="max-w-xl">').length, 1, 'a div is not');
assert.equal(findViolations('src/pages/admin/Settings.jsx', '<select className="w-full sm:max-w-xs">').length, 0);
assert.equal(findViolations('src/pages/admin/Orders.jsx', '<select className="w-full sm:max-w-xs">').length, 0 + 1, 'only Settings may cap an input');
assert.equal(findViolations('src/components/admin/PreviewPane.jsx', '<div className="mx-auto max-w-[400px]">').length, 0);
assert.equal(findViolations('src/pages/admin/Products.jsx', '<div className="mx-auto max-w-[400px]">').length, 1);
ok('the scanner catches split classes, variants and built-up classes, names the line, and honours only the allowlist');

const files = scanFiles();
for (const must of ['Settings.jsx', 'Orders.jsx', 'Products.jsx', 'Dashboard.jsx', 'PnL.jsx']) assert.ok(files.some((f) => f.endsWith('/' + must)), must + ' is scanned');
const violations = files.flatMap((f) => findViolations(f, read(f)));
assert.deepEqual(violations, [], 'a width cap was found on an admin page. File:line  token  tag\n  ' + violations.join('\n  '));
ok(`${files.length} admin files scanned (Settings, Orders and Products included): no width cap outside the allowlist`);

// ---- structure checks from update 83 (kept)
const pnl = read('src/pages/admin/PnL.jsx');
assert.match(pnl, /<div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-3">/);
assert.match(pnl, /grid items-stretch gap-4 lg:grid-cols-2/); assert.match(pnl, /data-pnl-notes/); assert.match(pnl, /mt-auto pt-2 text-sm text-ink-faint/);
ok('Profit and Loss: the period box sits next to the title, the two columns are two cards that end level');
const cou = read('src/pages/admin/Couriers.jsx');
assert.match(cou, /couriers\.length > 1 \? 'lg:grid-cols-2 lg:\[&>\*:last-child:nth-child\(odd\)\]:col-span-2' : ''/);
ok('Couriers: one courier = one full-width card; an odd last card spans both columns');
for (const f of ['Expenses', 'PromoCodes', 'Team']) assert.ok(/grid gap-4 rounded-md border border-ink\/10 bg-paper-soft p-6/.test(read(`src/pages/admin/${f}.jsx`)), f + ' form is a full-width card');
assert.match(read('src/pages/admin/Settings.jsx'), /className="min-w-0 flex-1 space-y-10"/);
assert.match(read('src/pages/admin/Products.jsx'), /className="grid min-w-0 flex-1 gap-4 rounded-md/);
ok('the form cards of Expenses, Promo codes and Team, and the Settings and Product forms, take the whole width left beside their preview');

// ===================================================================================== PART B: measured in a browser
async function findBrowserTools() {
  for (const dir of [root, process.env.BROWSER_TOOLS].filter(Boolean)) {
    try {
      const req = createRequire(path.join(path.resolve(dir), 'package.json'));
      const pick = (m) => [m, m?.default, m?.default?.default].find((x) => x && (typeof x.launch === 'function' || typeof x.executablePath === 'function'));
      const puppeteer = pick(await import(pathToFileURL(req.resolve('puppeteer-core')).href));
      const chromium = pick(await import(pathToFileURL(req.resolve('@sparticuz/chromium')).href));
      if (puppeteer && chromium) return { puppeteer, chromium };
    } catch { /* not here */ }
  }
  return null;
}

const tools = await findBrowserTools();
if (!tools) {
  console.log('  skip  PART B (measured in a browser) did not run: no browser tools here. Run it with BROWSER_TOOLS=<folder with puppeteer-core and @sparticuz/chromium>.');
} else {
  const req = createRequire(path.join(root, 'package.json'));
  const esbuild = req('esbuild');
  const { titleCaseResources } = await import(pathToFileURL(path.join(root, 'src/utils/titleCase.js')).href);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bynd-width-'));
  fs.writeFileSync(path.join(tmp, 'en.json'), JSON.stringify(titleCaseResources(JSON.parse(read('src/i18n/en.json')))));
  const cssFile = path.join(tmp, 'app.css');
  execFileSync(process.execPath, [path.join(root, 'node_modules/tailwindcss/lib/cli.js'), '-i', path.join(root, 'src/index.css'), '-o', cssFile], { cwd: root, stdio: 'ignore' });
  const css = fs.readFileSync(cssFile, 'utf8');

  const now = Math.floor(Date.now() / 1000);
  const ts = (d) => ({ seconds: now - d * 3600 * 7, toDate: () => new Date((now - d * 3600 * 7) * 1000) });
  const tenant = { id: 'bynd', slug: 'bynd', name: { en: 'BYNDMOVE' }, isActive: true, contact: { whatsapp: '01000000000', email: 'a@b.com' }, appearance: { mode: 'dark', announcement: { enabled: true, text: { en: 'COD', ar: 'COD' }, more: [] } }, theme: { accent: '#d4af37' }, brand: {}, hero: { slides: [] }, highlights: [], pages: {}, checkout: { fields: {}, customFields: [] }, shipping: { zones: [{ id: 'z1', name: { en: 'Cairo', ar: 'القاهرة' }, price: 60, active: true }, { id: 'z2', name: { en: 'Giza', ar: 'الجيزة' }, price: 70, active: true }] }, orderPrefix: 'BYNDMOVE', defaultCountryCode: '20' };
  const statuses = ['pending', 'pending', 'confirmed', 'delivered', 'pending', 'shipped', 'delivered', 'cancelled', 'processing', 'pending', 'delivered', 'returned', 'delivered', 'cancelled', 'pending'];
  const data = {
    orders: statuses.map((s, i) => ({ id: 'o' + i, tenantId: 'bynd', deleted: false, status: s, orderNumber: 1001 + i, orderNumberLabel: 'BYNDMOVE-' + (1001 + i), customer: { name: ['Omar Hassan', 'Mona Ali', 'Karim Adel'][i % 3], phone: '01012345678', address: 'Test Street 1, Cairo' }, totalAmount: 300 + i * 40, subtotal: 300 + i * 40, shippingFee: 60, items: [{ productId: 'p1', name: { en: 'My Running PRs' }, quantity: 1, unitPrice: 300, unitCost: 120 }], statusHistory: [{ status: s, at: ts(i) }], createdAt: ts(i), courier: i % 2 ? { id: 'c1', name: 'Bosta', kind: 'company', collectsCash: true, fee: 60, returnFeePercent: 100, assignedAt: ts(i) } : null })),
    products: Array.from({ length: 6 }, (_, i) => ({ id: 'p' + (i + 1), tenantId: 'bynd', deleted: false, isActive: true, name: { en: 'Product ' + (i + 1), ar: 'منتج ' + (i + 1) }, price: 200 + i * 50, stock: 10 + i, options: [], images: [], createdAt: ts(i) })),
    expenses: Array.from({ length: 6 }, (_, i) => ({ id: 'e' + i, tenantId: 'bynd', deleted: false, category: ['materials', 'shipping', 'marketing'][i % 3], amount: 120 + i * 30, date: '2026-12-' + String(10 + i), note: 'Test expense ' + i })),
    promoCodes: Array.from({ length: 4 }, (_, i) => ({ id: 'bynd__P' + i, tenantId: 'bynd', code: 'TEST' + (10 + i), type: 'percent', value: 10 + i, minOrder: 0, maxUses: 0, usedCount: i, isActive: i !== 3 })),
    couriers: [{ id: 'c1', tenantId: 'bynd', name: 'Bosta', kind: 'company', collectsCash: true, defaultFee: 60, fees: { z1: 55 }, returnFeePercent: 100, active: true }],
    courierSettlements: [],
    auditLogs: Array.from({ length: 10 }, (_, i) => ({ id: 'a' + i, action: 'product.update', entityType: 'product', entityId: 'p1', entityLabel: 'Product ' + i, actorName: 'Adham', actorEmail: 'o@x.com', at: ts(i), createdAt: ts(i), changes: [{ field: 'price', from: '200', to: '250' }] })),
    stockMovements: Array.from({ length: 10 }, (_, i) => ({ id: 's' + i, productId: 'p1', productName: 'Product 1', type: i % 2 ? 'sale' : 'restock', delta: i % 2 ? -1 : 10, after: 20 - i, at: ts(i), createdAt: ts(i), reason: 'Test', actorName: 'Adham' })),
    users: [{ id: 'u1', name: 'Adham', email: 'adham@x.com', role: 'owner', active: true }, { id: 'u2', name: 'Mona', email: 'mona@x.com', role: 'manager', active: true }, { id: 'u3', name: 'Karim', email: 'karim@x.com', role: 'staff', active: false }],
    tenants: [tenant], productCosts: [], counters: [{ id: 'bynd', current: 1015 }], tenantPrivate: [],
  };
  const stubs = [
    [/react-i18next$/, `import React from 'react'; import res from '${path.join(tmp, 'en.json')}';
      const look = (k, o = {}) => { const v = k.split('.').reduce((a, x) => (a ? a[x] : undefined), res); return typeof v === 'string' ? v.replace(/\\{\\{(\\w+)\\}\\}/g, (_, n) => (o[n] ?? '')) : (o.defaultValue ?? k); };
      export const useTranslation = () => ({ t: look, i18n: { language: 'en' } });
      export const Trans = ({ i18nKey, values }) => React.createElement('span', null, look(i18nKey, values || {}));`],
    [/context\/LanguageContext$/, `export const useLanguage=()=>({language:'en',toggleLanguage(){}});`],
    [/context\/AuthContext$/, `export const useAuth=()=>({logout(){},user:{uid:'u1',email:'owner@bynd.com'}});`],
    [/context\/TenantContext$/, `export const useTenant=()=>({tenant:globalThis.__tenant,role:'owner',profile:{uid:'u1',name:'Adham',role:'owner',tenantId:'bynd'},loading:false,loadFailed:false,reload(){}});`],
    [/(^|\/)config$/, `export const db={}; export const auth={currentUser:{uid:'u1',getIdToken:async()=>'t'}}; export const app={};`],
    [/^firebase\/(auth|app|storage)$/, `export const getAuth=()=>({}); export const initializeApp=()=>({}); export const onAuthStateChanged=()=>()=>{}; export const signOut=async()=>{}; export const signInWithEmailAndPassword=async()=>({}); export const sendPasswordResetEmail=async()=>{}; export const getStorage=()=>({});`],
    [/^firebase\/firestore$/, `
      const D = () => globalThis.__data;
      export const collection=(db,...p)=>({_name:p[p.length-1]}); export const query=(c)=>({_name:c._name});
      export const where=()=>({}); export const orderBy=()=>({}); export const limit=()=>({}); export const startAfter=()=>({}); export const documentId=()=>({}); export const serverTimestamp=()=>({seconds:0});
      export const getDocs=async(q)=>({docs:(D()[q._name]||[]).map((d)=>({id:d.id,data:()=>d})),size:(D()[q._name]||[]).length,empty:!(D()[q._name]||[]).length});
      export const doc=(...p)=>({id:p[p.length-1]||'x',path:p.slice(1).join('/'),_col:p.length>2?p[1]:p[0]?._name,_id:p[p.length-1]});
      export const getDoc=async(r)=>{const hit=(D()[r._col||'']||[]).find((d)=>d.id===r._id); return {exists:()=>!!hit,id:r._id,data:()=>hit};};
      export const addDoc=async()=>({id:'new'}); export const setDoc=async()=>{}; export const updateDoc=async()=>{}; export const deleteDoc=async()=>{};
      export const runTransaction=async(db,fn)=>fn({get:async()=>({exists:()=>false,data:()=>({})}),set(){},update(){}}); export const writeBatch=()=>({set(){},update(){},commit:async()=>{}});
      export const increment=(x)=>x; export const arrayUnion=(...a)=>a; export const arrayRemove=(...a)=>a; export const collectionGroup=(db,x)=>({_name:x});
      export const Timestamp={now:()=>({seconds:0}),fromDate:()=>({seconds:0})}; export const onSnapshot=()=>()=>{}; export const getFirestore=()=>({});`],
  ];
  const plugin = { name: 'stubs', setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => { const hit = stubs.findIndex(([rx]) => rx.test(a.path)); return hit >= 0 ? { path: a.path, namespace: 'stub', pluginData: hit } : null; });
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.pluginData][1], loader: 'js', resolveDir: root }));
  } };
  const setup = `globalThis.__tenant=${JSON.stringify(tenant)}; globalThis.__data=${JSON.stringify(data)};
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, members: ${JSON.stringify(data.users)}, users: ${JSON.stringify(data.users)} }) });`;
  const pages = { Dashboard: 'Dashboard', 'Profit and Loss': 'PnL', Couriers: 'Couriers', Expenses: 'Expenses', 'Promo Codes': 'PromoCodes', Team: 'Team', Activity: 'Activity', 'Stock History': 'StockHistory', Orders: 'Orders', Products: 'Products', Settings: 'Settings' };
  const missingPages = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.jsx') && !AUTH_SCREENS.has(f) && !Object.values(pages).includes(f.replace('.jsx', '')));
  const files = {};
  for (const [label, comp] of Object.entries(pages)) {
    await esbuild.build({ stdin: { contents: `import React from 'react'; import { createRoot } from 'react-dom/client'; import { MemoryRouter } from 'react-router-dom'; import Page from './src/pages/admin/${comp}.jsx'; ${setup}
createRoot(document.getElementById('root')).render(<MemoryRouter><Page /></MemoryRouter>);`, resolveDir: root, loader: 'jsx' }, bundle: true, format: 'iife', platform: 'browser', outfile: path.join(tmp, comp + '.js'), logLevel: 'silent', jsx: 'automatic', define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' }, plugins: [plugin], loader: { '.png': 'dataurl', '.svg': 'dataurl' } });
    fs.writeFileSync(path.join(tmp, comp + '.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body style="background:rgb(var(--paper));color:rgb(var(--ink));margin:0"><div id="root"></div><script src="${comp}.js"></script></body></html>`);
    files[label] = comp;
  }

  // real scrollbars (the headless default hides them), as on a computer: the content edge is then 1401 / 1241 instead of 1416 / 1256
  const browser = await tools.puppeteer.launch({ args: [...tools.chromium.args.filter((a) => a !== '--hide-scrollbars'), '--allow-file-access-from-files'], executablePath: await tools.chromium.executablePath(), headless: 'shell' });
  const TOLERANCE = 4; // px: the live preview frame is centred in its column
  const rows = []; const problems = [];
  // Each page is measured at 1440 and 1280 wide, without a scrollbar and with one. The headless browser cannot draw a classic
  // scrollbar, so "with a scrollbar" is the same page in a window 15 px narrower (1425 / 1265): the page then has exactly the width a
  // computer's Chrome gives it next to a 15 px scrollbar, and the content edge moves from 1416 / 1256 to 1401 / 1241.
  for (const [label, comp] of Object.entries(files)) for (const [width, bar] of [[1440, 0], [1440, 15], [1280, 0], [1280, 15]]) {
    const page = await browser.newPage();
    await page.setViewport({ width: width - bar, height: 1000, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(path.join(tmp, comp + '.html')).href);
    await new Promise((r) => setTimeout(r, 900));
    const res = await page.evaluate(() => {
      const rootEl = document.querySelector('#root > div');
      if (!rootEl || rootEl.getBoundingClientRect().height < 50) return { empty: true };
      const clientWidth = document.documentElement.clientWidth;
      const visible = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
      const isCard = (e) => { const s = getComputedStyle(e); const border = ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s['border' + k + 'Width']) > 0 && s['border' + k + 'Style'] !== 'none'); const bg = s.backgroundColor; return border || (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent'); };
      let lastRight = 0; let leftMost = 1e9;
      const walk = (e, inside) => { for (const c of e.children) { if (!visible(c)) continue; const b = c.getBoundingClientRect(); const card = b.width > 240 && b.height > 40 && isCard(c); if (card && !inside) { lastRight = Math.max(lastRight, b.right); leftMost = Math.min(leftMost, b.left); } walk(c, inside || card); } };
      // the Dashboard has a full-width header bar on purpose: its content is measured inside <main>
      walk(document.querySelector('main') || rootEl, false);
      return { clientWidth, scrollbar: innerWidth - clientWidth, lastRight: Math.round(lastRight), leftMost: Math.round(leftMost), overflowX: document.documentElement.scrollWidth > innerWidth };
    });
    await page.close();
    if (res.empty) { rows.push({ label, width, status: 'NOT RENDERED' }); problems.push(`${label} @${width}: the page did not render`); continue; }
    const edge = res.clientWidth - 24; // the page padding is px-6 = 24 px each side: 1416 / 1256 without a scrollbar, 1401 / 1241 with one
    const gap = edge - res.lastRight;
    const status = gap > TOLERANCE ? 'SHORT' : res.overflowX ? 'OVERFLOW' : res.leftMost < 23 ? 'LEFT' : 'ok';
    rows.push({ label, width, scrollbar: bar, edge, lastRight: res.lastRight, gap, status });
    if (status !== 'ok') problems.push(`${label} @${width}${bar ? ' (with a scrollbar)' : ''}: last block ends at ${res.lastRight}, the content edge is ${edge} (gap ${gap}px) [${status}]`);
  }
  await browser.close();

  const pad = (s, k) => String(s).padEnd(k);
  console.log('\n  page                window  scrollbar  content edge  last block right  gap   status');
  for (const r of rows) console.log('  ' + pad(r.label, 19) + pad(r.width, 8) + pad(r.scrollbar ?? '-', 11) + pad(r.edge ?? '-', 14) + pad(r.lastRight ?? '-', 18) + pad(r.gap ?? '-', 6) + r.status);
  console.log('');
  assert.deepEqual(missingPages, [], 'these admin pages are not in the browser pass: ' + missingPages.join(', '));
  assert.deepEqual(problems, [], 'a page ends short of the content edge:\n  ' + problems.join('\n  '));
  ok(`measured in a browser at 1440 and 1280, with and without a scrollbar (content edge 1416 / 1256 and 1401 / 1241): all ${Object.keys(files).length} admin pages (Settings, Orders and Products included) reach the content edge (tolerance ${TOLERANCE}px)`);
}
console.log('update83: all checks passed');
