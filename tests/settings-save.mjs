// Update 62: "Save settings" must really save EVERY setting.
// Bug found Dec 12, 2026: the Brand story (update 54) and the home product count (update 57) were sent by the
// Settings page but dropped by updateTenantSettings, so they were never stored. This test runs the REAL
// service with a pretend database and checks that nothing the page sends is dropped.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(import.meta.url);
const outfile = path.join(root, 'tests', `.settings-save-${process.pid}.cjs`);
await build({
  stdin: { contents: `
    export * from ${JSON.stringify(root + '/src/utils/settingsForm.js')};
    export { updateTenantSettings, SETTINGS_KEYS } from ${JSON.stringify(root + '/src/firebase/tenants.service.js')};`, resolveDir: root, loader: 'js' },
  bundle: true, format: 'cjs', platform: 'node', outfile, logLevel: 'error', define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'fake-firebase', setup(b) {
    b.onResolve({ filter: /^firebase\/firestore$/ }, (a) => ({ path: a.path, namespace: 'fake' }));
    b.onResolve({ filter: /\/config$/ }, (a) => ({ path: 'config', namespace: 'fake' }));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ loader: 'js', contents: a.path === 'config' ? 'export const db = {};' : `
      globalThis.__writes = [];
      export const doc = (db, ...p) => ({ path: p.join('/') });
      export const getDoc = async () => ({ exists: () => false });
      export const setDoc = async () => {};
      export const updateDoc = async (ref, data) => { globalThis.__writes.push({ ref, data }); };
      export const serverTimestamp = () => '<server time>';` }));
  } }],
});
const m = req(outfile); fs.rmSync(outfile, { force: true });
let n = 0; const ok = (l) => console.log('  ok', ++n, l);

// 1. a full form -> the shop record, then saved through the real service
const form = {
  accent: 'copper',
  appearance: { mode: 'dark', font: 'serif', radius: 'soft', annEnabled: true, annTextEn: 'Cash on delivery', annTextAr: 'الدفع عند الاستلام', annLink: '', annMore: [] },
  contact: { whatsapp: '01557929531', phone: '', email: '', instagram: 'https://www.instagram.com/byndmove', facebook: '', tiktok: '', addressEn: '', addressAr: '', floatingWhatsapp: true },
  logoUrl: 'https://a/logo.png', logoDarkUrl: '', slides: [], seconds: 6, fade: 'normal', autoplay: true, heroTextStyle: 'plain',
  highlights: [{ titleEn: 'Made to order', titleAr: 'يُصنع عند الطلب', textEn: '', textAr: '' }],
  story: { titleEn: 'Why BYNDMOVE', titleAr: 'لماذا BYNDMOVE', textEn: 'Athletes collect medals.', textAr: 'يجمع الرياضيون الميداليات.', images: ['https://a/1.jpg', '', '', ''] },
  homeProducts: '6',
  pages: m.pagesToForm(undefined),
};
const pub = m.buildPublicSettings(form);
const sent = { ...pub, defaultCountryCode: '20', checkout: { fields: {}, customFields: [], promoOnQuantityPrices: true }, shipping: { zones: [] } };
await m.updateTenantSettings('bynd', sent);
const w = globalThis.__writes;
assert.equal(w.length, 1); assert.equal(w[0].ref.path, 'tenants/bynd');
for (const key of Object.keys(sent)) {
  assert.ok(key in w[0].data, `"${key}" is sent by the Settings page but NOT saved by updateTenantSettings`);
  assert.deepEqual(w[0].data[key], sent[key], `"${key}" was saved with different content`);
}
assert.equal(w[0].data.updatedAt, '<server time>');
ok('every setting the page sends is written to the shop record (' + Object.keys(sent).length + ' parts incl. story and homeProductCount)');

// 2. the brand story and the home count have real content when saved
assert.equal(w[0].data.story.title.en, 'Why BYNDMOVE'); assert.deepEqual(w[0].data.story.images, ['https://a/1.jpg']);
assert.equal(w[0].data.homeProductCount, 6);
ok('the brand story (title, text, photo) and the home product count reach the database');

// 3. a part that is left out is simply not written (Firestore refuses `undefined`)
globalThis.__writes.length = 0;
await m.updateTenantSettings('bynd', { story: pub.story, hero: undefined });
assert.deepEqual(Object.keys(globalThis.__writes[0].data).sort(), ['story', 'updatedAt']);
ok('a missing part is skipped, nothing undefined is sent to Firestore');

// 4. the Settings page can only send names that the service knows (a new setting cannot be forgotten again)
const page = fs.readFileSync(path.join(root, 'src/pages/admin/Settings.jsx'), 'utf8');
const call = page.slice(page.indexOf('await updateTenantSettings(tenant.id, {'));
const body = call.slice(0, call.indexOf('\n      });'));
const names = [...body.matchAll(/^ {8}(\w+):/gm)].map((x) => x[1]);
assert.ok(names.includes('story') && names.includes('homeProductCount') && names.length >= 10, 'could not read the keys of the save call');
for (const k of names) assert.ok(m.SETTINGS_KEYS.includes(k), `Settings.jsx sends "${k}" but updateTenantSettings does not save it`);
for (const k of Object.keys(pub)) assert.ok(m.SETTINGS_KEYS.includes(k), `buildPublicSettings makes "${k}" but updateTenantSettings does not save it`);
ok('Settings.jsx and buildPublicSettings only use names listed in SETTINGS_KEYS (' + names.join(', ') + ')');
console.log('settings-save: all checks passed');
