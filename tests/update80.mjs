// Update 80: Title Case only for SHORT labels and without capitalised small words; no "Cash on Delivery" in the footer
// bottom line; the headline is never cut off.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleCase, titleCaseResources } from '../src/utils/titleCase.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json'));

// 1a. small words stay lower case (not at the start)
const expected = {
  'add to cart': 'Add to Cart', 'out of stock': 'Out of Stock', 'made to order': 'Made to Order', 'cash on delivery': 'Cash on Delivery',
  'Price: low to high': 'Price: Low to High', 'Sort by': 'Sort by', 'Have a promo code?': 'Have a promo code?',
  'back to shop': 'Back to Shop', 'track my order': 'Track My Order', 'email it to myself': 'Email It to Myself', 'save as picture': 'Save as Picture',
  'the collection': 'The Collection', 'what to look for': 'What to Look For', 'log in': 'Log in',
};
for (const [from, to] of Object.entries(expected)) assert.equal(titleCase(from), to, from);
ok('small words stay lower case: Add to Cart, Out of Stock, Made to Order, Cash on Delivery, Price: Low to High, Sort by, Have a promo code?');

// 1b. sentences and long text are left exactly as written
for (const s of [
  'Browse the collection and pick what fits your story.',
  'The products could not be loaded. Please check your internet connection and try again.',
  'Is this ok?', 'Done!', 'Total:', 'Choose your colours and quantities right now',
  'This is a long label with seven words',
]) assert.equal(titleCase(s), s, s);
ok('a text that ends with . ? ! or :, or has more than 6 words, stays exactly as written');

// 1c. every other rule is unchanged
assert.equal(titleCase('{{n}} pieces for {{price}}'), '{{n}} Pieces for {{price}}');
assert.equal(titleCase('Please choose: {{field}}'), 'Please Choose: {{field}}');
assert.equal(titleCase('See https://x.com/a or name@x.com'), 'See https://x.com/a or name@x.com');
assert.equal(titleCase('works with iPhone'), 'Works with iPhone');
assert.equal(titleCase('from 5 km'), 'From 5 km');
assert.equal(titleCase('e.g. name'), 'e.g. Name');
assert.equal(titleCase('Add-ons'), 'Add-ons'); assert.equal(titleCase('made-to-order'), 'Made-to-order');
assert.equal(titleCase('3d printed'), '3d Printed');
assert.deepEqual(titleCaseResources({ a: 'out of stock', b: ['sold out'], n: 5 }), { a: 'Out of Stock', b: ['Sold Out'], n: 5 });
const ph = (s) => (s.match(/\{\{[^}]*\}\}/g) || []).join('|');
const flat = (d, o = []) => { for (const v of Object.values(d)) typeof v === 'string' ? o.push(v) : flat(v, o); return o; };
for (const s of flat(en)) assert.equal(ph(titleCase(s)), ph(s), s);
ok('placeholders, links, e-mails, camelCase, units, e.g., hyphen words and digit-first words behave as before');

// what the real texts of the shop become
const out = titleCaseResources(en);
assert.equal(out.storefront.sortBy, 'Sort by');
assert.equal(out.storefront.related, 'Add-ons');
assert.equal(out.trust.cash, 'Cash on Delivery');
assert.equal(out.checkout.cod, 'Cash on Delivery');
const sentences = flat(en).filter((s) => /[.?!:]$/.test(s.trim()) || s.trim().split(/\s+/).length > 6);
assert.ok(sentences.length > 200, 'many sentences exist in the shop');
for (const s of sentences) assert.equal(titleCase(s), s);
ok('in the real texts: Sort by, Add-ons, Cash on Delivery; all ' + sentences.length + ' sentences and long texts are unchanged');

// 2. footer bottom line
const footer = read('src/components/storefront/StorefrontFooter.jsx');
assert.ok(!/footerNote/.test(footer));
assert.match(footer, /<bdi>© \{new Date\(\)\.getFullYear\(\)\} \{shopName\}<\/bdi>/);
assert.match(read('src/utils/trust.js'), /id: 'cash'/); // the product page strip keeps it
ok('footer bottom line is only "© year shop"; the product page strip keeps Cash on delivery');

// 3. headline never clipped
const fit = read('src/components/storefront/FitHeadline.jsx');
assert.match(fit, /export const MIN_PX = 14/);
assert.match(fit, /size >= MIN_PX/); assert.match(fit, /el\.style\.whiteSpace = 'normal'/); assert.match(fit, /overflowWrap = 'anywhere'/);
assert.match(fit, /el\.style\.whiteSpace = ''/);
assert.ok(!/Math\.max\(10,/.test(fit), 'the old 10 px floor is gone');
ok('headline: shrinks while it can stay at least 14 px on one line; below that it wraps instead of being cut off; reset on every measure');
console.log('update80: all checks passed');
