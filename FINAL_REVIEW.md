# FINAL_REVIEW.md: full code review and pre-launch test plan

Written Dec 13, 2026 for the shop platform (first shop: BYNDMOVE). Read this file and PROJECT_NOTES.md at the start of the review chat.
Purpose: after ALL feature updates are finished ("feature freeze"), review the whole code once, remove what is not needed, find problems a customer would see, and test everything before the shop opens to the public.

## 0. How to start (paste this as the first message of the review chat)

"Continue the shop platform. Do the FINAL REVIEW (see FINAL_REVIEW.md). Feature freeze: no new features, only fixes and cleanup. Here is the current repo zip."

The owner uploads: the fresh GitHub zip; and later the screenshots asked for in phase I. The owner has no coding background: plain language, one step at a time, exact clicks. Never ask for passwords, keys or tokens.

## 1. Rules of the review

1. No new features. Only: fix, remove, test, document.
2. Every fix gets a test that FAILS on the old code and PASSES on the new code (like tests/settings-save.mjs). Show that proof.
3. Remove code only with proof: it is not reachable (build graph + grep), tests and build still pass, one category per update zip.
4. Anything destructive or architectural (deleting data, splitting login, upgrading Firebase) = ask the owner first, with what / why / alternatives / impact.
5. Say honestly what could not be tested (real browser, real phone, Firestore rules, real Firebase). Ask for screenshots for anything visual.
6. Deliver as update-N.zip with ONLY changed files (+ firestore.rules only if changed, and say so). Update PROJECT_NOTES.md (changelog + changed sections) every time.
7. Findings go in REVIEW_REPORT.md (see section 6), sorted by severity.

## 2. What the Dec 13, 2026 audit already found (seed list: verify, then fix)

| # | Finding | Severity | What to do |
|---|---|---|---|
| 1 | Settings dropped the Brand story and the home product count on Save (a field list in updateTenantSettings missed them). FIXED in update 62 | was Major | Phase B looks for the same kind of bug everywhere else |
| 2 | 25 loose copies of source files sit in the repo ROOT (15 .jsx, 6 .mjs test files, ar.json, en.json, images.js, trust.js), left by drag-and-drop uploads. About two thirds differ from the real files in src/ and tests/, so they are OLD copies. The build ignores them | Minor (confusing, risk of editing the wrong file) | Owner deletes them on GitHub (steps in phase F) |
| 3 | Two unused leftover folders: dataconnect/ and src/dataconnect-generated/ (4 files, imported by nothing) | Minor | Owner deletes them on GitHub |
| 4 | npm audit (production dependencies): 25 vulnerabilities, 1 critical (websocket-driver), 6 high (firebase direct, @firebase/firestore, @grpc/grpc-js, react-router, undici); 18 moderate | Major to check, usually low real risk in the browser | Phase E: read each advisory, upgrade in its own careful update (never `npm audit fix --force`), owner tests login after |
| 5 | About 51 of 1178 English texts show no static use (many are false positives: texts built from variables, for example team.role_*, appearance.mode_*, options.type_*) | Cosmetic | Phase F: check each one against dynamic use before removing |
| 6 | Main shop file is about 930 kB (the build warns); Firebase Auth loads for every visitor | Minor | Phase G: decide about the login split (needs the owner's approval) |
| 7 | Staff can move an order up to Delivered (a decision, not a bug) | Decision | Ask the owner if staff should stop at Shipped |
| 8 | Vercel Hobby plan is for non-commercial use only | Blocker for going commercial | Upgrade to Pro when real sales start (owner decides) |
| 9 | Pages with NO render test: admin Dashboard, Expenses, P&L, Promo codes, Team, Activity, Stock history, Couriers, Login, Signup, and the new Orders "Add sale" page as a whole (only its form is tested) | Gap | Phase C and I |
| 10 | firestore.rules have never been tested with the Firebase emulator | Gap | Phase E |

## 3. Phases (do them in this order; tick each one in REVIEW_REPORT.md)

### Phase A: baseline (30 min)
- `npm ci`, `npm test` (all files green), `npm run build`, English/Arabic text parity, note the bundle sizes.
- Read PROJECT_NOTES.md sections 6 (rules that must not be broken) and 7 (known limits).
- Pass: all green. Record the numbers (test files, kB) in the report.

### Phase B: "silent drop" audit (the Brand story class of bug) (most important)
The bug: a form sends a value, a function in the middle ignores it, nothing is saved, no error. Check EVERY place where data goes from a screen to the database:
1. Settings (every tab: Look, Home banner, Shop content incl. highlights / story / text pages, Checkout form, Shipping, Contact, Alerts + Telegram, Backup).
2. Products (names, descriptions, price, cost, stock mode, quantity prices, package price, minimum / maximum, options with conditions, overlay words, wall designer, video, category, featured, linked products, pictures).
3. Couriers (fees per area), courier handovers, Expenses, Promo codes, Team accounts, Telegram settings, order status moves, order customer edits.
4. The customer's checkout: every field of the form must arrive in the saved order (name, phone, email, address fields, notes, custom fields, wall pieces, option answers, promo code, order token).
5. The new "Add sale" form (api/manual-sale).
Method for each form: list its fields -> find the build function and the service function -> compare key by key -> write a ROUND-TRIP test (save through the real service with a pretend database, read it back, load it into the form again, compare) -> add a guard like the SETTINGS_KEYS test so a new field can never be forgotten again. Also check the reverse: data read from the database that a screen never shows.

### Phase C: what the customer can see (storefront)
For every page and state, check English and Arabic, light and dark, phone and laptop:
- Home: banner with 1, 3 and 5 slides, home count 0 / 2 / 4, brand story empty and filled, highlights 0-4, top bar, footer, WhatsApp button.
- Products page: sort, category chips (0 / 1 / 2+ categories), sold out, coming soon, loading, failed load.
- Product page for each product type: from stock, made to order, stock first, per-colour stock, wall designer, package price, quantity prices, options with conditions, video, gallery, sold-out colour, typed words.
- Cart, Checkout (areas, promo, wrong inputs, fee unknown), Thank-you + receipt, Track, policy pages, menu, "shop not found", 404, offline.
- NEVER visible to a customer: "undefined", "NaN", "[object Object]", raw translation keys (like manualSale.save), English words on Arabic pages (except brand names), the inside id "bynd", test data, Firebase or code error messages, prices without a currency, "Loading..." forever, broken or stretched pictures, text cut by the top bar, content hidden under the buy bar or the WhatsApp button.
- Method: server-render checks with realistic and with EMPTY / broken data (like tests/product-page.mjs), a script that finds raw keys and "undefined" in every rendered page, plus owner screenshots (phase I).

### Phase D: money and stock integrity
- Price is computed only on the server; quote = order for every product type; rounding (package prices) exact; discount and promo rules; shipping fee; free-shipping threshold.
- Stock: sale, manual sale, Add stock, Adjust, cancel, return, per-colour counting, "stock first then made to order"; two orders at the same moment; duplicate order token; stock history lines.
- Reports: dashboard, P&L, courier balances, exports agree with each other for the same set of orders (one fixture, all totals compared).
- Limits: spam limits, per-phone limit, promo guess limit.

### Phase E: security
- firestore.rules: go collection by collection (who reads, who writes, what fields); write emulator tests (Firebase emulator on GitHub Actions) or, if the owner does not want that yet, a written line-by-line review plus manual staff / manager / owner / anonymous tests in phase I.
- API functions (create-order, quote, track, telegram, team, manual-sale): login check, role check, input validation, rate limits, error messages that leak nothing.
- Secrets: grep the repo for keys / tokens / service account text; env var names only in the notes; `.env` ignored.
- Browser: no dangerouslySetInnerHTML with user text; typed words are text only; links are https only; the preview mode accepts drafts only from the admin page of the same site.
- Public data that is public by design: shop record (incl. ownerUid), products. Check nothing private (costs, customer data, Telegram chat) is in a public document.
- Signup closed (VITE_ALLOW_SIGNUP unset and "Enable create (sign-up)" off in Firebase Auth).
- Dependencies: the npm audit items from the seed list; upgrade plan; owner tests admin login / logout / staff login / forgot password right after.

### Phase F: remove what is not needed (cleanup)
Each item = proof + one small update:
1. Loose root copies (25 files). Owner steps on GitHub: open the repo > click the file > the "..." button (top right) > "Delete file" > Commit. Do a few at a time, wait for the green tick in Vercel, open the shop.
2. dataconnect/ and src/dataconnect-generated/: same, "Delete directory".
3. Unused texts (after checking dynamic use), unused exports (script: exports no other file imports), unused CSS classes, unused packages in package.json (depcheck), commented-out code, console.log, TODO / FIXME.
4. README rewrite, `.env.example` with variable NAMES only, mark firebase.json unused (the shop runs on Vercel).
5. Check `vite build` output has no files that should not ship (test fixtures, previews).

### Phase G: speed and reliability
- Bundle size and what loads on the first visit; images (Cloudinary sizes, priority, lazy); decide about the login split (Firebase Auth ~12% of the download) with the owner.
- Error handling: every `await` in a screen has a failure state (the admin pages already have LoadError; check the storefront and the new Add sale page); ErrorBoundary; chunk-reload after a new publish.
- Reads: pages that read all orders (dashboard, couriers) are fine for thousands; write down the limit.
- Lighthouse on a phone for home, product, checkout (owner runs pagespeed.web.dev, or sends a screenshot).

### Phase H: accessibility and comfort
- Tap targets >= 44 px on the shop, focus visible, keyboard use of the menu / cart / gallery, contrast of the accent colour in light and dark, form labels, reduced motion, RTL mirroring of arrows and layouts, Arabic number forms.

### Phase I: live rehearsal with the owner (use TESTING_PLAN.md batches; merge, do not duplicate)
Owner does it on a phone AND a laptop, in English and in Arabic, and sends screenshots. The assistant gives each step with exact clicks and the expected result:
1. Place 6 test orders: one of each product type (hexagon wall with 3 + 4 pieces and two colours; each My PRs sport with standard and with own title / own distance; an extra plate), with and without a promo, each delivery area once.
2. Wrong inputs: bad phone, letters in the name, empty required options, sold-out colour, wrong promo, a double tap on Place order.
3. Thank-you + receipt (picture, PDF), Track my order (right and wrong phone).
4. Admin: Telegram message arrives, move each order through the statuses, assign a courier, cancel one, return one with restock, record a handover, Add sale (WhatsApp, with stock and without), add an expense, check the dashboard line "website / outside", P&L, Excel exports, stock history, activity log.
5. Staff account: can only move orders one step; cannot cancel, return, see costs, add a sale, open settings. Manager: no team / settings.
6. Settings: change something in EVERY tab, Save, reload the page, confirm it stayed, and confirm the shop shows it (this is the Brand story test, for every setting).
7. Backup download; restore plan written.
8. Offline test (airplane mode) on checkout and on admin pages.

### Phase J: go-live checklist
Fresh backup -> second reset (orders, counters, rateLimits, expenses, courierSettlements, auditLogs, stockMovements; KEEP products, couriers, promo codes; NEVER delete tenants, users or tenantPrivate) -> switch off test promo and test staff -> firestore.rules published and read back in the console -> authorized domains in Firebase Auth -> env vars present in Vercel -> custom domain (optional) -> Vercel Pro -> uptime check -> one last rehearsal order, then reset again so the first real order is BYNDMOVE-1001 -> announce.

## 4. Tools to use (everything free)
- Existing: npm test (all test files), npm run build, esbuild bundles of the real services with a pretend Firestore, server renders of real pages, jsdom checks kept OUTSIDE the repo.
- Add during the review: a script that finds raw translation keys / "undefined" / "NaN" in rendered pages; round-trip tests per form; an import-graph script for unused files; depcheck; Firebase emulator (optional, GitHub Actions).

## 5. Definition of done
All phases ticked; no Blocker or Major finding left open; every fixed finding has a test that failed before; the owner's rehearsal passed on phone and laptop in English and Arabic; PROJECT_NOTES.md updated; the go-live checklist done in order.

## 6. REVIEW_REPORT.md format (create it in the review chat)
For each finding: ID, severity (Blocker / Major / Minor / Cosmetic), where (file or screen), what the customer or the team would see, how to reproduce, the fix, the test that proves it, status (open / fixed in update N / accepted by owner). At the top: a count per severity and a list of what could NOT be tested.
