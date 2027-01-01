// Update 85: go-live fixes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { titleCase } from '../src/utils/titleCase.js';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

assert.equal(titleCase('Please fill in: {{field}}'), 'Please fill in: {{field}}');
assert.equal(titleCase('Add to cart'), 'Add to Cart');

const checkout = read('src/pages/storefront/Checkout.jsx');
assert.match(checkout, /setError\(''\);\s+\}, \[form, custom, zoneId, governorate\]\);/);
assert.ok(checkout.indexOf('const [error, setError]') < checkout.indexOf('}, [form, custom, zoneId, governorate]);'));


const vercel = JSON.parse(read('vercel.json'));
assert.equal(vercel.headers[0].headers.find((h) => h.key === 'X-Frame-Options').value, 'SAMEORIGIN');
assert.equal(vercel.rewrites.length, 1);
console.log('update85: all checks passed');
