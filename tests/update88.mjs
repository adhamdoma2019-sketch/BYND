// Update 88: the product page shows a product already downloaded at once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cachedProduct, rememberProducts, forgetProduct } from '../src/utils/productCache.js';

const p = { id: 'a', tenantId: 'bynd', isActive: true, deleted: false };
rememberProducts([p, { ...p, id: 'off', isActive: false }], 1000);
assert.equal(cachedProduct('a', 'bynd', 2000), p);
assert.equal(cachedProduct('a', 'other', 2000), null, 'never another shop');
assert.equal(cachedProduct('off', 'bynd', 2000), null);
assert.equal(cachedProduct('a', 'bynd', 1000 + 6 * 60 * 1000), null, 'old copies are not shown');
forgetProduct('a');
assert.equal(cachedProduct('a', 'bynd', 2000), null);

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
assert.match(read('src/pages/storefront/ProductPage.jsx'), /cachedProduct\(productId, tenant\.id\)/);
assert.match(read('src/pages/storefront/StorefrontLayout.jsx'), /prefetchProduct\(id\)/);
console.log('update88: all checks passed');
