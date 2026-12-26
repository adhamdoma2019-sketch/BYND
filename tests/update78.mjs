// Update 78: typed checkout details survive a reload (this tab only); Save as picture / PDF says it is ready.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanDraft, loadCheckoutDraft, saveCheckoutDraft, clearCheckoutDraft } from '../src/utils/checkoutDraft.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));
const keys = ['name', 'phone', 'street', 'notes'];
const fake = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const st = fake();
saveCheckoutDraft('bynd', { form: { name: 'Omar', phone: '01012345678', street: '', evil: '<b>x</b>' }, custom: { q1: 'hi', q2: true, q3: '' }, zoneId: 'z1', governorate: 'cairo' }, keys, st);
const back = loadCheckoutDraft('bynd', keys, st);
assert.deepEqual(back, { form: { name: 'Omar', phone: '01012345678' }, custom: { q1: 'hi', q2: true }, zoneId: 'z1', governorate: 'cairo' });
assert.equal(loadCheckoutDraft('other-shop', keys, st), null, 'a draft belongs to one shop');
ok('typed details, the shop\'s own answers and the chosen area are kept; unknown keys and empty values are dropped; one draft per shop');

saveCheckoutDraft('bynd', { form: { name: '   ' }, custom: {}, zoneId: '', governorate: '' }, keys, st);
assert.equal(st.m.size, 0, 'an empty form leaves nothing behind');
saveCheckoutDraft('bynd', { form: { name: 'A'.repeat(900) } }, keys, st);
assert.equal(loadCheckoutDraft('bynd', keys, st).form.name.length, 400);
clearCheckoutDraft('bynd', st); assert.equal(loadCheckoutDraft('bynd', keys, st), null);
ok('an empty form stores nothing, long text is cut, clearing removes it');

const broken = fake(); broken.setItem('checkout-draft:bynd', '{not json'); assert.equal(loadCheckoutDraft('bynd', keys, broken), null);
const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
assert.equal(loadCheckoutDraft('bynd', keys, blocked), null);
saveCheckoutDraft('bynd', { form: { name: 'x' } }, keys, blocked); clearCheckoutDraft('bynd', blocked);
assert.equal(cleanDraft('x', keys), null);
ok('broken or blocked storage never breaks the page');

const co = read('src/pages/storefront/Checkout.jsx');
assert.match(co, /loadCheckoutDraft\(tenant\.id, fieldKeys\)/);
assert.match(co, /saveCheckoutDraft\(tenant\.id, \{ form, custom, zoneId, governorate \}, fieldKeys\)/);
assert.match(co, /clearCheckoutDraft\(tenant\.id\);\s*clearCart\(\);/);
assert.match(co, /draftGov\?\.key \|\| ''/);
assert.ok(read('src/utils/checkoutDraft.js').includes('sessionStorage'), 'kept in this tab only (sessionStorage), never localStorage');
assert.ok(!/localStorage/.test(read('src/utils/checkoutDraft.js').replace(/\/\/.*$/gm, '')), 'no localStorage');
ok('checkout: restored on load, saved on every change, removed when the order is placed; only a governorate / area that still exists is restored');

const card = read('src/components/storefront/ReceiptCard.jsx');
assert.match(card, /setDone\(true\)/); assert.match(card, /data-receipt-saved/); assert.match(card, /setTimeout\(\(\) => setDone\(false\), 12000\)/);
assert.ok(en.receipt.saved && ar.receipt.saved);
ok('Save as picture / PDF shows a "your file is ready" note for 12 seconds');
console.log('update78: all checks passed');
