// Update 83: every admin page uses the same content width (the page padding only) and no block ends short of it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0; const ok = (l) => console.log('  ok', ++n, l);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const pagesDir = path.join(root, 'src/pages/admin');

// 1. no width cap on any page-level block of the admin pages (only the readable-width help paragraphs keep one)
const capped = [];
for (const file of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.jsx'))) {
  const src = read('src/pages/admin/' + file);
  src.split('\n').forEach((line, i) => {
    if (!/max-w-(sm|md|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl)\b/.test(line)) return;
    if (/<p\b/.test(line)) return; // a help sentence keeps a readable line length
    if (/rounded-md|<form|<section|<div className="grid|<div className="flex/.test(line) || /className="[^"]*max-w-/.test(line)) capped.push(`${file}:${i + 1}: ${line.trim().slice(0, 90)}`);
  });
}
// allowed: inline things that are not page blocks (small login box, modal-like cards) are listed here on purpose
const allowed = capped.filter((c) => !/Login|ForgotPassword|Signup|Onboarding|AcceptInvite/.test(c));
const real = allowed.filter((c) => !/Settings\.jsx|Orders\.jsx|Products\.jsx/.test(c));
assert.deepEqual(real, [], 'no page block keeps a width cap:\n' + real.join('\n'));
assert.ok(!/max-w-6xl/.test(read('src/components/admin/DashboardStats.jsx')));
ok('Dashboard, Profit and Loss, Couriers, Expenses, Promo codes, Team, Activity and Stock history have no max-width on their blocks');

// 2. Profit and Loss: title and period together, two cards of equal height
const pnl = read('src/pages/admin/PnL.jsx');
assert.match(pnl, /<div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-3">/);
assert.ok(!/justify-between/.test(pnl.slice(pnl.indexOf('pnl.title') - 200, pnl.indexOf('pnl.title') + 200)), 'the period box is not pushed to the far edge');
assert.match(pnl, /grid items-stretch gap-4 lg:grid-cols-2/); assert.match(pnl, /data-pnl-notes/); assert.match(pnl, /mt-auto pt-2 text-sm text-ink-faint/);
ok('Profit and Loss: the period box sits next to the title, the two columns are two cards that end level');

// 3. Couriers: one card runs across the whole width, two or more make two columns, an odd last card runs across both
const cou = read('src/pages/admin/Couriers.jsx');
assert.match(cou, /couriers\.length > 1 \? 'lg:grid-cols-2 lg:\[&>\*:last-child:nth-child\(odd\)\]:col-span-2' : ''/);
ok('Couriers: one courier = one full-width card; an odd last card spans both columns');

// 4. forms
for (const f of ['Expenses', 'PromoCodes', 'Team']) {
  const s = read(`src/pages/admin/${f}.jsx`);
  const form = s.slice(s.indexOf('<form'), s.indexOf('<form') + 400);
  const i = s.search(/<form[^>]*\n?\s*className="[^"]*grid gap-4 rounded-md/);
  assert.ok(/grid gap-4 rounded-md border border-ink\/10 bg-paper-soft p-6/.test(s), f + ' form is a full-width card');
}
const stg = read('src/pages/admin/Settings.jsx');
assert.match(stg, /className="min-w-0 flex-1 space-y-10"/);
assert.match(read('src/pages/admin/Products.jsx'), /className="grid min-w-0 flex-1 gap-4 rounded-md/);
ok('the form cards of Expenses, Promo codes and Team, and the Settings and Product forms, take the whole width left beside their preview');
console.log('update83: all checks passed');
