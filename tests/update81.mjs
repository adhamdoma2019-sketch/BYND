// Update 81: the small section of the shop menu is back (restored from the file as it was before update 79).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const menu = read('src/components/storefront/StorefrontMenu.jsx');

// the three big entries are exactly as in update 79 (Home, Products, Track my order)
assert.equal((menu.match(/className=\{item\(/g) || []).length, 3);
assert.ok(menu.indexOf("t('menu.home')") < menu.indexOf("t('menu.products')") && menu.indexOf("t('menu.products')") < menu.indexOf("t('track.footerLink')"));
ok('the three big entries are unchanged: Home, Products, Track my order');

// the small section: the same markup the menu had before update 79
for (const piece of [
  '<div className="mt-4 border-t border-ink/10 pt-4">',
  '<p className="px-3 pb-1 text-xs uppercase tracking-wider text-ink-faint">{t(\'menu.info\')}</p>',
  // the pre-79 link look (small, light text) with a 44 px tap area instead of py-2 (36 px)
  "className={'flex min-h-[44px] items-center rounded px-3 text-sm transition hover:bg-paper-dim ' + (pathname === `${base}/page/${id}` ? 'font-semibold text-brass-dark' : 'text-ink-soft')}",
  '{t(`policies.${id}`)}',
  '{links.whatsapp && (',
  "className=\"mt-4 block rounded border border-ink/15 py-3 text-center text-sm font-semibold transition hover:border-brass hover:text-brass-dark\"",
  "{t('menu.chat')}",
]) assert.ok(menu.includes(piece), 'restored: ' + piece.slice(0, 60));
assert.match(menu, /const pages = availablePolicyPages\(tenant, language\);/);
assert.match(menu, /const links = contactLinks\(tenant\.contact, \{/);
assert.match(menu, /\{pages\.length > 0 && \(/);
ok('thin divider, small heading, small light links and the WhatsApp link are the pre-update-79 markup');

// About us is the first small link (the written pages come in the shop\'s own order, About first)
const store = read('src/utils/storefront.js');
assert.match(store, /POLICY_PAGES = \['about'/);
ok('About us is the first of the small links');

// the footer is untouched
const footer = read('src/components/storefront/StorefrontFooter.jsx');
assert.match(footer, /availablePolicyPages\(tenant, language\)/);
ok('the footer still lists the same pages (the same links in both places is fine)');
console.log('update81: all checks passed');
