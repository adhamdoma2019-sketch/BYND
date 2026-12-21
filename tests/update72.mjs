// Update 72: the home page product count offers every number 0-12 and "All products".
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME_COUNT_CHOICES, homeCountChoices, ALL_HOME_PRODUCTS, cleanHomeCount, homeProductCount, featuredProducts, hasMoreThanFeatured } from '../src/utils/productList.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const en = JSON.parse(read('src/i18n/en.json')); const ar = JSON.parse(read('src/i18n/ar.json'));

assert.equal(HOME_COUNT_CHOICES.length, 14);
for (let i = 0; i <= 12; i++) assert.ok(HOME_COUNT_CHOICES.includes(i), 'choice ' + i);
assert.ok(HOME_COUNT_CHOICES.includes(ALL_HOME_PRODUCTS));
ok('the list offers None, 1, 2 ... 12 and All products');

assert.equal(cleanHomeCount(ALL_HOME_PRODUCTS), ALL_HOME_PRODUCTS);
assert.equal(cleanHomeCount(String(ALL_HOME_PRODUCTS)), ALL_HOME_PRODUCTS);
assert.equal(cleanHomeCount(13), 13); assert.equal(cleanHomeCount(101), 4); assert.equal(cleanHomeCount(998), 4); assert.equal(cleanHomeCount(-1), 4);
assert.equal(cleanHomeCount(1), 1); assert.equal(cleanHomeCount(0), 0);
assert.equal(homeProductCount({}), 4, 'a shop that never chose keeps 4');
assert.equal(homeProductCount({ homeProductCount: 4 }), 4);
ok('"all" and every number 0-12 are accepted; other values fall back to 4; unset keeps 4');

// update 73: the list follows the number of products the shop has
assert.deepEqual(homeCountChoices(5), [0, 1, 2, 3, 4, 5, ALL_HOME_PRODUCTS]);
assert.deepEqual(homeCountChoices(1), [0, 1, ALL_HOME_PRODUCTS]);
assert.deepEqual(homeCountChoices(0), [0, 1, ALL_HOME_PRODUCTS], 'an empty shop still gets a sensible list');
assert.equal(homeCountChoices(30).length, 32);
assert.ok(homeCountChoices(3, 8).includes(8), 'an earlier choice above the product count is kept in the list');
assert.ok(!homeCountChoices(3, 2).includes(8));
ok('the dropdown goes up to the number of products the shop has (plus All), and keeps an earlier higher choice');

const products = Array.from({ length: 30 }, (_, i) => ({ id: 'p' + i, name: { en: 'P' + i }, price: 100, stock: 5, isActive: true }));
assert.equal(featuredProducts(products, ALL_HOME_PRODUCTS).length, 30);
assert.equal(featuredProducts(products, 1).length, 1);
assert.equal(hasMoreThanFeatured(products, ALL_HOME_PRODUCTS), false, 'no "View all" button when everything is shown');
assert.equal(hasMoreThanFeatured(products, 5), true);
ok('All shows every product and no "View all" button; 1 shows one');

// the live preview and the save both clean the value with cleanHomeCount (which keeps "all")
assert.match(read('src/utils/preview.js'), /out\.homeProductCount = cleanHomeCount\(out\.homeProductCount\)/);
assert.match(read('src/utils/settingsForm.js'), /homeProductCount: cleanHomeCount\(f\.homeProducts\)/);
ok('the live preview and Save both clean the value with the same function, so "all" survives');

const st = read('src/pages/admin/Settings.jsx');
assert.match(st, /homeProductsAll/); assert.match(st, /homeProductsOne/);
assert.equal(en.settingsPage.homeProductsOne, '1 product'); assert.ok(en.settingsPage.homeProductsAll && ar.settingsPage.homeProductsAll && ar.settingsPage.homeProductsOne);
ok('Settings shows "1 product" and "All products" with English and Arabic texts');
console.log('update72: all checks passed');
