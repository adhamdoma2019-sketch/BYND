// Update 65: the customer picks a GOVERNORATE, and the delivery area (with its price) follows.
// The typed "City / Governorate" box is switched off by default (still there, one switch away).
//
// Checked here: the 27 governorates and their two languages, the map onto the shop's six areas,
// the area list the checkout shows, the server refusing a cheaper area than the governorate's,
// a real order saved with the governorate, the new default of the city box, and the screens.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import {
  GOVERNORATES,
  ZONE_SLOTS,
  GOVERNORATE_KEYS,
  zoneGovernorates,
  deliveryChoices,
  governorateByKey,
} from '../src/utils/governorates.js';
import * as serverGov from '../api/_lib/governorates.js';
import { placeOrder, validateInput } from '../api/_lib/placeOrder.js';
import { getQuote } from '../api/_lib/quote.js';
import { resolveFieldSettings, FIELDS_VERSION } from '../src/utils/checkoutFields.js';
import * as serverFields from '../api/_lib/fields.js';
import { buildOrderMessage } from '../api/_lib/telegram.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const en = JSON.parse(read('src/i18n/en.json'));
const ar = JSON.parse(read('src/i18n/ar.json'));
let n = 0;
const ok = (l) => console.log('  ok', ++n, l);

// The owner's six real areas (ids, names and prices as they are in his shop today).
const OWNER_ZONES = [
  { id: 'zsdz54t', name: { en: 'Cairo and Giza', ar: 'القاهرة والجيزة' }, price: 70, active: true, freeAbove: null },
  { id: 'zgumeoj', name: { en: 'Alexandria', ar: 'الإسكندرية' }, price: 90, active: true, freeAbove: null },
  { id: 'zbug6sr', name: { en: 'Delta and Canal cities', ar: 'الدلتا ومدن القناة' }, price: 95, active: true, freeAbove: null },
  { id: 'zuagrf5', name: { en: 'Upper Egypt (Beni Suef to Sohag)', ar: 'الصعيد (بني سويف إلى سوهاج)' }, price: 100, active: true, freeAbove: null },
  { id: 'zekfayp', name: { en: 'Qena, Luxor and Aswan', ar: 'قنا والأقصر وأسوان' }, price: 130, active: true, freeAbove: null },
  { id: 'zuexhpj', name: { en: 'Red Sea, Sinai and North Coast', ar: 'البحر الأحمر وسيناء والساحل الشمالي' }, price: 150, active: true, freeAbove: null },
];
const ownerShop = (extra = {}) => ({ id: 'bynd', slug: 'bynd', isActive: true, shipping: { zones: OWNER_ZONES }, ...extra });

// ----- 1. the 27 governorates, in both languages -----
assert.equal(GOVERNORATES.length, 27, 'Egypt has 27 governorates');
assert.equal(new Set(GOVERNORATE_KEYS).size, 27, 'no repeated governorate');
for (const g of GOVERNORATES) {
  assert.ok(g.key && g.en && g.ar, 'every governorate has a key and both names');
  assert.ok(ZONE_SLOTS.some((s) => s.slot === g.slot), `${g.key} belongs to one of the six areas`);
  assert.equal(en.governorates[g.key], g.en, `${g.key} English name comes from i18n`);
  assert.equal(ar.governorates[g.key], g.ar, `${g.key} Arabic name comes from i18n`);
}
assert.deepEqual(Object.keys(en.governorates), GOVERNORATE_KEYS, 'the English i18n list is the same list');
assert.deepEqual(Object.keys(ar.governorates), GOVERNORATE_KEYS, 'the Arabic i18n list is the same list');
ok('27 governorates, each with an English and an Arabic name in i18n');

// ----- 2. browser and server copies are identical -----
assert.deepEqual(GOVERNORATES, serverGov.GOVERNORATES, 'the server list must match the browser list');
assert.deepEqual(ZONE_SLOTS, serverGov.ZONE_SLOTS, 'the server area list must match the browser list');
ok('browser and server governorate lists are identical');

// ----- 3. each governorate lands on the right one of the owner's six areas -----
const perZone = Object.fromEntries(OWNER_ZONES.map((z) => [z.id, zoneGovernorates(z)]));
assert.deepEqual(perZone.zsdz54t, ['cairo', 'giza']);
assert.deepEqual(perZone.zgumeoj, ['alexandria']);
assert.ok(perZone.zbug6sr.includes('qalyubia') && perZone.zbug6sr.includes('port-said') && perZone.zbug6sr.includes('beheira'));
assert.ok(perZone.zuagrf5.includes('beni-suef') && perZone.zuagrf5.includes('sohag') && perZone.zuagrf5.includes('minya'));
assert.deepEqual(perZone.zekfayp, ['qena', 'luxor', 'aswan']);
assert.ok(perZone.zuexhpj.includes('red-sea') && perZone.zuexhpj.includes('south-sinai') && perZone.zuexhpj.includes('matrouh'));
const all = Object.values(perZone).flat();
assert.equal(all.length, 27, 'every governorate belongs to exactly one of the six areas');
assert.equal(new Set(all).size, 27, 'no governorate is in two areas');
ok('the 27 governorates split across the six areas with none left out and none counted twice');

// ----- 4. what the shop ticked wins; an area with none is still offered -----
const ticked = { id: 'zzz', name: { en: 'Anything', ar: 'أي حاجة' }, price: 40, active: true, governorates: ['cairo'] };
assert.deepEqual(zoneGovernorates(ticked), ['cairo'], 'the shop\'s own ticks are used');
assert.deepEqual(zoneGovernorates({ ...ticked, governorates: [] }), [], 'an empty tick list means none');
assert.deepEqual(zoneGovernorates({ ...ticked, governorates: ['cairo', 'not-a-governorate'] }), ['cairo'], 'junk keys are dropped');
// a shop that copied the six areas under new ids is still recognised by their names
assert.deepEqual(zoneGovernorates({ id: 'znew1', name: { en: 'Cairo and Giza', ar: 'القاهرة والجيزة' }, price: 50 }), ['cairo', 'giza']);
const choices = deliveryChoices([
  ...OWNER_ZONES,
  { id: 'zpickup', name: { en: 'Pick up from the workshop', ar: 'استلام من الورشة' }, price: 0, active: true },
  { id: 'zoff', name: { en: 'Old area', ar: 'منطقة قديمة' }, price: 5, active: false, governorates: ['cairo'] },
]);
assert.equal(choices.governorates.length, 27);
assert.deepEqual(choices.governorates.find((g) => g.key === 'alexandria'), {
  key: 'alexandria',
  name: { en: 'Alexandria', ar: 'الإسكندرية' },
  zoneId: 'zgumeoj',
  price: 90,
});
assert.equal(choices.governorates.find((g) => g.key === 'cairo').price, 70);
assert.equal(choices.governorates.find((g) => g.key === 'aswan').price, 130);
assert.deepEqual(choices.otherZones, [{ id: 'zpickup', name: { en: 'Pick up from the workshop', ar: 'استلام من الورشة' }, price: 0 }]);
ok('the shop\'s own ticks win, an area with no governorates is still offered by name, a switched-off area is not offered');

// ----- 5. the SERVER decides: a governorate cannot be paired with a cheaper area -----
const picked = serverGov.resolveDelivery(ownerShop(), { governorate: 'cairo', zoneId: 'zuexhpj' });
assert.deepEqual(picked, { zoneId: 'zsdz54t', governorate: governorateByKey('cairo'), refused: false }, 'Cairo is charged the Cairo area, whatever area was sent');
const refused = serverGov.resolveDelivery(
  { id: 'bynd', shipping: { zones: OWNER_ZONES.filter((z) => z.id !== 'zekfayp') } },
  { governorate: 'luxor' }
);
assert.equal(refused.refused, true, 'a governorate with no area of its own is not quietly given another area');
assert.equal(refused.zoneId, '');
// a shop that has not mapped anything keeps working exactly as before
const plain = { id: 'other', shipping: { zones: [{ id: 'z1', name: 'One', price: 30, active: true }] } };
assert.deepEqual(serverGov.resolveDelivery(plain, { governorate: 'cairo', zoneId: 'z1' }), {
  zoneId: 'z1',
  governorate: null,
  refused: false,
});
ok('the governorate decides the area on the server; an area the shop has not mapped still works as before');

// ----- 6. a real order: the fee is the governorate's, and the order keeps it -----
const L = (en, ar = en) => ({ en, ar });
const pretendDb = (tenant) => {
  const store = new Map(
    Object.entries({
      'tenants/bynd': tenant,
      'products/p1': { tenantId: 'bynd', name: L('Plate', 'لوحة'), price: 500, stock: 20, isActive: true, deleted: false },
      'productCosts/p1': { tenantId: 'bynd', costPrice: 200, optionCosts: {} },
    })
  );
  let auto = 0;
  let chain = Promise.resolve();
  const ref = (cc, id) => ({
    col: cc,
    id,
    path: `${cc}/${id}`,
    get: async () => snap(ref(cc, id)),
    collection: (sub) => ({ doc: (sid) => ref(`${cc}/${id}/${sub}`, sid ?? `auto${++auto}`) }),
  });
  const snap = (r) => ({ exists: store.has(r.path), data: () => structuredClone(store.get(r.path)) });
  const db = {
    store,
    collection: (cc) => ({ doc: (id) => ref(cc, id ?? `auto${++auto}`) }),
    getAll: async (...refs) => refs.map(snap),
    runTransaction(fn) {
      const run = async () => {
        const w = [];
        const tx = {
          getAll: async (...r) => r.map(snap),
          update: (r, d) => w.push(['u', r, d]),
          set: (r, d, op) => w.push(['s', r, d, op]),
        };
        const out = await fn(tx);
        for (const [k, r, d, op] of w) {
          store.set(r.path, k === 'u' ? { ...store.get(r.path), ...d } : op?.merge ? { ...(store.get(r.path) || {}), ...d } : d);
        }
        return out;
      };
      const p = chain.then(run, run);
      chain = p.catch(() => {});
      return p;
    },
  };
  return db;
};
const customer = { name: 'Ali Hassan', phone: '01000000000', street: '15 Nile Street', building: '4' };
const body = (extra) => ({
  tenantId: 'bynd',
  customer,
  items: [{ productId: 'p1', quantity: 1, selections: {} }],
  ...extra,
});
let db = pretendDb(ownerShop());
const order = await placeOrder(db, validateInput(body({ governorate: 'alexandria', zoneId: 'zsdz54t' })));
assert.equal(order.totalAmount, 590, '500 + 90 (Alexandria), not 500 + 70 (the area the browser asked for)');
const savedOrder = db.store.get(`orders/${order.orderId}`);
assert.equal(savedOrder.shippingFee, 90);
assert.deepEqual(savedOrder.shipping.governorate, { key: 'alexandria', en: 'Alexandria', ar: 'الإسكندرية' });
assert.equal(savedOrder.shipping.zoneId, 'zgumeoj');
assert.deepEqual(savedOrder.customer.governorate, { key: 'alexandria', en: 'Alexandria', ar: 'الإسكندرية' });
assert.match(savedOrder.customer.address, /Alexandria/, 'the courier address carries the governorate');
assert.doesNotMatch(savedOrder.customer.address, /Cairo/, 'and not the area the browser tried');
// an area with no governorates keeps working as before, with no governorate on the order
db = pretendDb(ownerShop());
const plainOrder = await placeOrder(db, validateInput(body({ zoneId: 'zekfayp' })));
assert.equal(plainOrder.totalAmount, 630, '500 + 130 (Qena, Luxor and Aswan)');
assert.equal(db.store.get(`orders/${plainOrder.orderId}`).shipping.governorate, undefined);
// a governorate with no area of its own is refused, never given another area's price
db = pretendDb(ownerShop({ shipping: { zones: OWNER_ZONES.filter((z) => z.id !== 'zekfayp') } }));
const refusedOrder = await (async () => {
  try {
    await placeOrder(db, validateInput(body({ governorate: 'luxor', zoneId: 'zsdz54t' })));
    return null;
  } catch (e) {
    return e.code;
  }
})();
assert.equal(refusedOrder, 'ZONE_REQUIRED', 'no area for Luxor: the order is refused, not charged the Cairo price');
assert.equal([...db.store.keys()].filter((k) => /^orders\/[^/]+$/.test(k)).length, 0, 'nothing was saved');
ok('a real order is charged the governorate\'s own area, saved with the governorate, and refused when that area is off');

// ----- 7. the checkout preview shows the same fee -----
db = pretendDb(ownerShop());
const quote = await getQuote(db, { tenantId: 'bynd', items: [{ productId: 'p1', quantity: 1, selections: {} }], governorate: 'aswan', zoneId: 'zsdz54t' });
assert.equal(quote.shippingFee, 130);
assert.equal(quote.total, 630);
assert.deepEqual(quote.governorate, { key: 'aswan', en: 'Aswan', ar: 'أسوان' });
ok('the preview charges the same fee as the order (Aswan = 130, not the 70 sent with it)');

// ----- 8. the typed "City / Governorate" box is off by default -----
const fresh = resolveFieldSettings(undefined);
assert.deepEqual(fresh.city, { show: false, required: false }, 'a new shop does not ask for the city');
assert.deepEqual(serverFields.resolveFieldSettings(undefined).city, { show: false, required: false });
// the owner's shop saved the old default (city shown): it gets the new default once
const oldSaved = { city: { show: true, required: true }, street: { show: true, required: true } };
assert.deepEqual(resolveFieldSettings(oldSaved).city, { show: false, required: false }, 'an old saved setting gets the new default');
assert.deepEqual(resolveFieldSettings(oldSaved, 1).city, { show: false, required: false });
// once the shop saves the form again, exactly what it sees is what it gets (switch it back on any time)
const kept = resolveFieldSettings({ ...oldSaved, city: { show: true, required: false } }, FIELDS_VERSION);
assert.deepEqual(kept.city, { show: true, required: false }, 'switched back on by the shop: shown again');
// ...and saving the form once writes what it showed: the box stays off until the shop ticks it
const savedOff = resolveFieldSettings(oldSaved); // what the Settings page shows and then saves
assert.deepEqual(resolveFieldSettings(savedOff, FIELDS_VERSION).city, { show: false, required: false }, 'saved off: stays off');
assert.deepEqual(resolveFieldSettings(oldSaved, FIELDS_VERSION).city, { show: true, required: true }, 'a shop that saved with it on keeps it on');
// every other field is untouched by the new version
assert.deepEqual(resolveFieldSettings(oldSaved).street, { show: true, required: true });
assert.deepEqual(serverFields.resolveFieldSettings(oldSaved), resolveFieldSettings(oldSaved), 'server and browser agree');
ok('the city box is off by default, off for shops saved before update 65, and respected once the shop saves again');

// ----- 9. the screens -----
const checkoutSrc = read('src/pages/storefront/Checkout.jsx');
assert.match(checkoutSrc, /deliveryChoices\(zones\)/);
assert.match(checkoutSrc, /t\(`governorates\.\$\{g\.key\}`/);
assert.match(checkoutSrc, /data-delivery-select/);
assert.match(checkoutSrc, /governorate, promoCode: appliedCode/);
assert.match(checkoutSrc, /tenant\.checkout\?\.fieldsVersion/);
const settingsSrc = read('src/pages/admin/Settings.jsx');
assert.match(settingsSrc, /toggleZoneGovernorate/);
assert.match(settingsSrc, /fieldsVersion: FIELDS_VERSION/);
assert.match(settingsSrc, /governorates: Array\.isArray\(f\.governorates\)/);
const ordersSrc = read('src/pages/admin/Orders.jsx');
assert.match(ordersSrc, /data-order-governorate/);
assert.match(ordersSrc, /order\.shipping\.governorate/);
const serviceSrc = read('src/firebase/orders.service.js');
assert.match(serviceSrc, /governorate: governorate \|\| ''/);
ok('the checkout, the admin settings, the order screen and the browser-to-server call all use the governorate');

// ----- 10. the Telegram alert carries the governorate -----
const msg = buildOrderMessage(
  {
    order: {
      orderType: 'normal',
      totalAmount: 590,
      customer: { name: 'Ali', phone: '0100', address: '15 Nile St, 4, Alexandria' },
      items: [],
      shipping: { zoneId: 'zgumeoj', zoneName: { en: 'Alexandria', ar: 'الإسكندرية' }, governorate: { key: 'alexandria', en: 'Alexandria', ar: 'الإسكندرية' }, fee: 90 },
    },
    orderNumberLabel: 'BYNDMOVE-1100',
  },
  'ar'
);
assert.match(msg, /📍 الإسكندرية · الإسكندرية/);
const noGov = buildOrderMessage(
  { order: { orderType: 'normal', totalAmount: 100, customer: { name: 'Ali' }, items: [], shipping: { zoneName: { en: 'Pickup' } } }, orderNumberLabel: 'X-1' },
  'en'
);
assert.match(noGov, /📍 Pickup/);
assert.doesNotMatch(noGov, /·/);
ok('the Telegram order message shows the governorate next to the area (and just the area when there is none)');

// ----- 11. the real checkout page, drawn with the owner's six areas -----
const stubs = {
  'react-router-dom': `import React from 'react'; export const useParams=()=>({slug:'bynd'}); export const useNavigate=()=>()=>{}; export const useLocation=()=>({hash:'',pathname:'/store/bynd/checkout'}); export const Link=({children,to,...p})=>React.createElement('a',{...p,href:to},children);`,
  'react-i18next': `export const useTranslation=()=>({t:(k,o)=>k+(o&&o.amount!==undefined?'['+o.amount+']':'')});`,
};
const outfile = path.join(root, 'tests', `.u65-${process.pid}.cjs`);
await build({
  stdin: { contents: `export { default } from ${JSON.stringify(root + '/src/pages/storefront/Checkout.jsx')};`, resolveDir: root, loader: 'js' },
  bundle: true,
  format: 'cjs',
  platform: 'node',
  outfile,
  logLevel: 'error',
  jsx: 'automatic',
  define: { 'import.meta.env': '{}' },
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/server'],
  plugins: [
    {
      name: 'stubs',
      setup(b) {
        b.onLoad({ filter: /pages[\\/]storefront[\\/]Checkout\.jsx$/ }, (a) => {
          let src = fs.readFileSync(a.path, 'utf8');
          const before = src;
          src = src
            .replace('const [quote, setQuote] = useState(null);', 'const [quote, setQuote] = useState(globalThis.__quote || null);')
            .replace('const [quoteFailed, setQuoteFailed] = useState(false);', 'const [quoteFailed, setQuoteFailed] = useState(globalThis.__failed === true);')
            .replace("const [quoteArea, setQuoteArea] = useState('');", "const [quoteArea, setQuoteArea] = useState(globalThis.__quote ? (globalThis.__quoteArea ?? '') : '');");
          if (src === before || !src.includes('globalThis.__failed') || !src.includes('globalThis.__quoteArea')) throw new Error('update65 test: the page changed shape, update this test');
          return { contents: src, loader: 'jsx' };
        });
        b.onResolve({ filter: /^(react-router-dom|react-i18next)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: root }));
        b.onResolve({ filter: /(context\/(Cart|Language|Storefront)Context|orders\.service|shared\/LanguageSwitch|storefront\/WallCartCard)$/ }, (a) => ({ path: a.path, namespace: 'stub2' }));
        b.onLoad({ filter: /.*/, namespace: 'stub2' }, (a) => {
          const p = a.path;
          let c = 'export default ()=>null;';
          if (/CartContext/.test(p)) c = "export const keyOf=(i)=>i.productId+'|'+JSON.stringify(i.selections||{}); export const useCart=()=>({items:globalThis.__items,subtotal:globalThis.__items.reduce((s,i)=>s+Number(i.lineTotal??i.unitPrice*i.quantity),0),clearCart(){}});";
          if (/LanguageContext/.test(p)) c = "export const useLanguage=()=>({language:globalThis.__lang||'en'});";
          if (/StorefrontContext/.test(p)) c = "export const useStorefront=()=>({tenant:globalThis.__tenant,mode:'light'});";
          if (/orders\.service/.test(p)) c = 'export const createOrder=async()=>({}); export const getQuote=async()=>({});';
          if (/WallCartCard/.test(p)) c = "import React from 'react'; export default ({lines})=>React.createElement('div',{'data-wall-card':lines.length});";
          return { contents: c, loader: 'js', resolveDir: root };
        });
      },
    },
  ],
});
const require = createRequire(import.meta.url);
const Checkout = require(outfile).default;
fs.rmSync(outfile, { force: true });
const React = require('react');
const { renderToString } = require('react-dom/server');
const draw = (tenant, lang = 'en', quote = null) => {
  globalThis.__quote = quote;
  globalThis.__failed = false;
  globalThis.__items = [{ productId: 'p1', name: { en: 'Plate', ar: 'لوحة' }, quantity: 1, unitPrice: 500, optionLabels: [] }];
  globalThis.__tenant = tenant;
  globalThis.__lang = lang;
  return renderToString(React.createElement(Checkout)).replace(/<!-- -->/g, '');
};

let h = draw(ownerShop());
assert.match(h, /<option value="g:cairo"/, 'the governorates are offered');
assert.match(h, /<option value="g:alexandria"/);
assert.match(h, /governorates\.luxor/);
assert.doesNotMatch(h, /<option value="g:none"/);
assert.match(h, /<option value="" selected="">checkout\.chooseGovernorate<\/option>/);
assert.doesNotMatch(h, /checkoutFields\.city/, 'the typed city box is gone');
assert.match(h, /checkoutFields\.street/, 'the address boxes are still asked for');
assert.doesNotMatch(h, /<optgroup/, 'no "other areas" group when every area is mapped');
// the owner's shop as it is saved today (city switched on, saved before update 65): the box is gone
h = draw({
  ...ownerShop(),
  checkout: { fields: { city: { show: true, required: true }, street: { show: true, required: true } } },
});
assert.doesNotMatch(h, /checkoutFields\.city/, 'the saved old default does not bring the typed city back');
assert.match(h, /checkoutFields\.street/);
// an area with no governorates shows up under "other areas"
h = draw({ ...ownerShop(), shipping: { zones: [...OWNER_ZONES, { id: 'zpickup', name: { en: 'Pick up', ar: 'استلام' }, price: 0, active: true }] } });
assert.match(h, /<optgroup label="checkout\.otherAreas"/);
assert.match(h, /<option value="z:zpickup">Pick up<\/option>/, 'update 67: the name only, no price in the dropdown');
assert.doesNotMatch(h, /<option[^>]*>[^<]*(EGP|—|\d{2})/, 'update 67: no option shows a price');
// Arabic: the same governorates, in Arabic (the names come from i18n, so the key is the label here)
h = draw(ownerShop(), 'ar');
assert.match(h, /<option value="g:cairo"/);
assert.doesNotMatch(h, /checkoutFields\.city/, 'never asked for, in Arabic too');
ok('the real checkout page offers the 27 governorates, no typed city box, and keeps the other areas selectable');

console.log('ALL ' + n + ' UPDATE-65 CHECK GROUPS PASSED');
