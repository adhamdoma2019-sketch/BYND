// Update 68 (owner request): (1) the home heading reads "The Collection" with capitals;
// (2) the example order number on "Track my order" follows the shop's own prefix (BYNDMOVE, not a fixed BYND).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { orderNumberExample } from '../src/utils/orderExample.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

assert.equal(JSON.parse(read('src/i18n/en.json')).storefront.collection, 'The Collection');
ok('English heading is "The Collection" (capital T and C)');

assert.equal(orderNumberExample({ orderPrefix: 'BYNDMOVE', slug: 'bynd' }), 'BYNDMOVE-1001');
assert.equal(orderNumberExample({ orderPrefix: 'bynd move', slug: 'x' }), 'BYND MOVE-1001');
assert.equal(orderNumberExample({ slug: 'bynd' }), 'BYND-1001', 'no prefix: the shop id, like the server');
assert.equal(orderNumberExample({}), 'ORD-1001');
assert.equal(orderNumberExample(null), 'ORD-1001');
ok('example follows the shop prefix, then the shop id, then ORD (same rule as the server)');

const track = read('src/pages/storefront/TrackOrder.jsx');
assert.match(track, /placeholder=\{orderNumberExample\(tenant\)\}/);
for (const lang of ['en', 'ar']) assert.ok(!/BYND-1001/.test(read(`src/i18n/${lang}.json`)), 'no fixed BYND-1001 text is left in ' + lang);
ok('the Track page uses the shop prefix; no fixed "BYND-1001" text remains');
console.log('update68: all checks passed');
