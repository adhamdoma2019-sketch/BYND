// Update 76: visual QA fixes of the storefront (arrows, unfinished slides, one content width, tap sizes, one heading size).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const gallery = read('src/components/storefront/ProductGallery.jsx');
const hero = read('src/components/storefront/Hero.jsx');
const pages = Object.fromEntries(['Checkout', 'OrderConfirmation', 'PolicyPage', 'ProductPage', 'ProductsPage', 'TrackOrder'].map((k) => [k, read(`src/pages/storefront/${k}.jsx`)]));

// 1
assert.ok(!/galleryPrev|galleryNext/.test(gallery)); assert.match(gallery, /role="tablist"/);
ok('gallery: the two arrow buttons are gone, the dots stay');
// 2
assert.match(hero, /slide\.ctaLabel && active/); assert.ok(!/slide\.headline && active/.test(hero));
ok('hero: every slide that has button text draws its button (update 79 reverses the headline rule of update 76)');
// 3
assert.ok(!/max-w-sm/.test(pages.OrderConfirmation)); assert.ok((pages.OrderConfirmation.match(/max-w-md/g) || []).length >= 3);
ok('thank-you: the whole column is max-w-md');
// 4
for (const k of ['PolicyPage', 'ProductPage', 'ProductsPage', 'TrackOrder']) assert.match(pages[k], /<main className="mx-auto (w-full )?max-w-6xl px-5 [^"]*sm:px-8/, k + ' main is max-w-6xl');
assert.match(pages.Checkout, /<div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8">\s*<div className="max-w-lg">/);
assert.match(pages.PolicyPage, /<div className="max-w-3xl">/); assert.match(pages.TrackOrder, /<div className="max-w-xl">/);
ok('one content width max-w-6xl with the same side padding on every shop page; narrow content keeps its own inner width');
// 5
assert.match(pages.Checkout, /text-xs text-ink-soft" data-fee-hint/);
ok('checkout fee hint uses text-ink-soft');
// 6
assert.match(hero, /flex h-11 w-11 items-center justify-center/);
assert.match(read('src/components/storefront/ProductCard.jsx'), /mt-auto flex min-h-\[44px\] items-center justify-center rounded bg-ink/);
assert.match(read('src/components/storefront/ProductCard.jsx'), /inline-flex min-h-\[44px\] items-center after:absolute/);
assert.ok((pages.Checkout.match(/min-h-\[44px\] w-full rounded border/g) || []).length >= 2);
assert.match(read('src/pages/storefront/TrackOrder.jsx'), /'mt-1 min-h-\[44px\] w-full rounded border/);
for (const k of ['PolicyPage', 'ProductsPage', 'TrackOrder', 'ProductPage']) assert.match(pages[k], /inline-flex min-h-\[44px\] items-center text-sm text-brass-dark/);
ok('tap targets: hero dots, card button and title, checkout / track inputs and every Back to shop link are 44 px');
// 7
assert.ok(!/sm:text-5xl/.test(pages.ProductsPage)); assert.match(pages.ProductsPage, /text-3xl font-bold tracking-tight sm:text-4xl/);
ok('"All products" uses the same heading size as The Collection and the text pages');
// 8
assert.match(pages.ProductPage, /data-buy-bar-fade/);
ok('the fixed buy bar has a soft fade above it');
console.log('update76: all checks passed');
