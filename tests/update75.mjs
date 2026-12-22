// Update 75: the admin product list loads small resized pictures and lazy-loads the cards below the first rows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// images.js reads Vite settings (import.meta.env): replace them with an empty object, as the other picture tests do
const tmp = path.join(os.tmpdir(), 'bynd-images-admin.tmp.mjs');
fs.writeFileSync(tmp, fs.readFileSync(path.join(root, 'src/utils/images.js'), 'utf8').replace(/import\.meta\.env\./g, '({})?.'));
const { optimizedImage, imageSrcSet, ADMIN_CARD_WIDTHS, ADMIN_CARD_SIZES } = await import(pathToFileURL(tmp).href);
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const url = 'https://res.cloudinary.com/demo/image/upload/v1/hex/black.png';
assert.deepEqual(ADMIN_CARD_WIDTHS, [320, 640]);
assert.equal(optimizedImage(url, 640), 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v1/hex/black.png');
const set = imageSrcSet(url, ADMIN_CARD_WIDTHS);
assert.match(set, /w_320\/v1\/hex\/black\.png 320w, .*w_640\/v1\/hex\/black\.png 640w/);
assert.equal(imageSrcSet('https://example.com/a.jpg', ADMIN_CARD_WIDTHS), undefined, 'a picture that is not a Cloudinary link stays as it is');
assert.equal(optimizedImage('https://example.com/a.jpg', 640), 'https://example.com/a.jpg');
assert.match(ADMIN_CARD_SIZES, /33vw/);
ok('Cloudinary pictures get two small sizes (320 / 640 px, auto format + quality, never enlarged); other links are untouched');

const page = read('src/pages/admin/Products.jsx');
const card = page.slice(page.indexOf('data-admin-card-image') - 900, page.indexOf('data-admin-card-image') + 40);
assert.match(card, /src=\{optimizedImage\(p\.imageUrl, ADMIN_CARD_WIDTHS\[1\]\)\}/);
assert.match(card, /srcSet=\{imageSrcSet\(p\.imageUrl, ADMIN_CARD_WIDTHS\)\}/);
assert.match(card, /sizes=\{ADMIN_CARD_SIZES\}/);
assert.match(card, /loading=\{index < 6 \? 'eager' : 'lazy'\}/);
assert.match(card, /decoding="async"/);
assert.match(card, /bg-paper-dim/);
assert.ok(!/src=\{p\.imageUrl\}/.test(page), 'no admin card loads the original file any more');
ok('the admin card uses the small copy, the first six cards load at once, the others load when reached, a soft grey box holds the place');

// the product FORM preview must stay as it was: it still shows the picture the shop typed / uploaded
const field = read('src/components/admin/ImageField.jsx');
assert.ok(!/optimizedImage|ADMIN_CARD/.test(field), 'the image field of the product form is untouched');
ok('the picture box inside the product form is untouched');
console.log('update75: all checks passed');
