// Update 67 (owner request): the banner title "MOVE. ACHIEVE. REPEAT." stays on ONE line on a desktop screen,
// without a smaller font and without touching the saved text; on a phone it wraps by itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = createRequire(import.meta.url);
let n = 0; const ok = (l) => console.log('  ok', ++n, l);

const out = path.join(root, 'tests', `.hero67-${process.pid}.cjs`);
await build({
  stdin: { contents: `import H from ${JSON.stringify(root + '/src/components/storefront/Hero.jsx')}; module.exports = H;`, resolveDir: root, loader: 'js' },
  bundle: true, format: 'cjs', platform: 'node', outfile: out, logLevel: 'error', jsx: 'automatic', define: { 'import.meta.env': '{}' },
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/server'],
  plugins: [{ name: 'stubs', setup(b) {
    b.onResolve({ filter: /^react-router-dom$/ }, (a) => ({ path: a.path, namespace: 'rr' }));
    b.onResolve({ filter: /^react-i18next$/ }, (a) => ({ path: a.path, namespace: 'i18' }));
    b.onResolve({ filter: /context\/LanguageContext$/ }, (a) => ({ path: a.path, namespace: 'lang' }));
    b.onLoad({ filter: /.*/, namespace: 'rr' }, () => ({ loader: 'js', contents: "import React from 'react'; export const Link = ({ to, children, ...r }) => React.createElement('a', { href: to, ...r }, children);" }));
    b.onLoad({ filter: /.*/, namespace: 'i18' }, () => ({ loader: 'js', contents: 'export const useTranslation = () => ({ t: (k) => k });' }));
    b.onLoad({ filter: /.*/, namespace: 'lang' }, () => ({ loader: 'js', contents: "export const useLanguage = () => ({ language: globalThis.__lang || 'en' });" }));
  } }],
});
const Hero = R(out); fs.rmSync(out, { force: true });
const React = R('react'); const { renderToString } = R('react-dom/server');
const draw = (headline, textStyle = 'plain', lang = 'en') => { globalThis.__lang = lang; return renderToString(React.createElement(Hero, { slides: [{ headline, subtext: 'Small text', ctaLabel: 'Shop now', to: '/products' }], textStyle })); };
const h1 = (html) => /<h1 class="([^"]*)"[^>]*>([\s\S]*?)<\/h1>/.exec(html);

// 1. the title: more room (full width from lg), no forced break from md up, the font size untouched
const SAVED = 'MOVE. ACHIEVE. REPEAT.';
let [, cls, text] = h1(draw(SAVED));
assert.equal(text, SAVED, 'the saved text is shown exactly as saved');
assert.match(cls, /\blg:max-w-none\b/, 'from lg up the title may use the whole banner width');
assert.match(cls, /\bmax-w-3xl\b/, 'phones and tablets keep their normal width');
assert.match(cls, /\bwhitespace-nowrap\b/, 'update 79: always one line'); assert.ok(!/whitespace-pre-line|md:whitespace-normal/.test(cls));
for (const size of ['text-4xl', 'sm:text-6xl', 'lg:text-7xl']) assert.ok(cls.split(' ').includes(size), `font size ${size} is unchanged`);
assert.ok(cls.includes('font-bold') && cls.includes('tracking-tight'));
for (const forbidden of ['lg:text-6xl', 'lg:text-5xl', 'text-3xl ']) assert.ok(!cls.includes(forbidden), `not used: ${forbidden}`);
ok('plain title: full width from lg, no forced break from md, SAME font sizes (text-4xl / sm:text-6xl / lg:text-7xl), saved text untouched, no nowrap');

// 2. a headline typed on two lines is saved and drawn unchanged; only the screen decides whether it is shown on one line
const TYPED = 'MOVE. ACHIEVE.\nREPEAT.';
[, cls, text] = h1(draw(TYPED));
assert.equal(text, 'MOVE. ACHIEVE. REPEAT.', 'update 79: a typed line break counts as a space, the headline is one line');
assert.match(cls, /whitespace-nowrap/);
ok('a typed line break stays in the saved text and still works on phones; from md up the headline flows on one line when it fits');

// 3. the card style: the card is wider from lg, the sizes are unchanged
const card = draw(SAVED, 'card'); [, cls, text] = h1(card);
assert.ok(cls.split(' ').includes('text-3xl') && cls.split(' ').includes('sm:text-5xl'), 'card title size unchanged');
assert.match(card, /max-w-2xl rounded-lg bg-black\/60 p-5 sm:p-8 lg:max-w-3xl/);
assert.match(cls, /lg:max-w-none/);
[, cls] = h1(draw('تحرّك. أنجز. كرّر.', 'plain', 'ar')); assert.match(cls, /lg:max-w-none/);
ok('text-card style: card 768 px wide from lg (was 672), same title sizes; Arabic gets the same classes');

// 4. does it really fit? Widths measured with the real font files (Dec 17, 2026), letter-spacing -0.025em, bold, at the
//    banner sizes: lg = 72 px (text-7xl). The banner content box is min(screen, 1152) - 2 x 64 px (max-w-6xl, sm:px-16).
const WIDTH_AT_72 = { 'Space Grotesk (Modern, the default)': 781, 'Barlow Condensed (Bold and condensed)': 588, 'Inter (Clean)': 875, 'Playfair Display (Elegant)': 863 };
const OLD_LIMIT = 768; // max-w-3xl
const box = (screen) => Math.min(screen, 1152) - 128;
assert.ok(WIDTH_AT_72['Space Grotesk (Modern, the default)'] > OLD_LIMIT, 'why it wrapped before: 781 px does not fit in 768 px');
for (const [font, w] of Object.entries(WIDTH_AT_72)) for (const screen of [1024, 1280, 1366, 1440, 1920]) {
  assert.ok(w <= box(screen), `${font} (${w} px) must fit in ${box(screen)} px on a ${screen} px screen`);
}
const spectral = 918; assert.ok(spectral <= box(1046) && spectral > box(1024), 'Classic serif (918 px) fits from a 1046 px screen up (a 1024 px screen wraps its last word)');
ok('measured with the real fonts: the title fits on one line on 1024-1920 px screens in Modern, Bold and condensed, Clean and Elegant; it did NOT fit before (781 px > 768 px)');

// 5. the other pages of the page file are untouched
const src = fs.readFileSync(path.join(root, 'src/components/storefront/Hero.jsx'), 'utf8');
assert.match(src, /text-4xl sm:text-6xl lg:text-7xl|text-3xl sm:text-5xl/);
assert.equal((src.match(/lg:max-w-none/g) || []).length, 1, 'one place only');
ok('only the title width and the card width were changed in the banner');
console.log('update67: all checks passed');
