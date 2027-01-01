// Update 79 / 80: the SHORT fixed English texts of the shop and the admin (labels, buttons, headings) are written in
// Title Case. It is done ONCE on the English templates when the page loads, BEFORE names and numbers are put into
// them, so text the owner typed (product names, descriptions, headlines, banner copy) is never touched. The files
// en.json / ar.json are not changed. Arabic has no capitals and is not touched.
//
// Rules (update 80):
//  - LONG text is left exactly as written: a string that ends with . ? ! or : , or that has more than 6 words, is a
//    sentence, not a label.
//  - small words (a an and as at but by for from in into of on or the to with) stay lower case, except the FIRST word of
//    the string and a LAST word of three or more letters (Look For, Log in, Sort by, Add to Cart, Made to Order,
//    Cash on Delivery, Price: Low to High). Two-letter small words at the very end (by, in, on, to ...) stay lower case.
//  - every other word starts with a capital; {{placeholders}} are kept; links, e-mail addresses, camelCase (iPhone),
//    words starting with a digit, units (km kg cm mm ml px) and e.g. / i.e. / etc. are kept;
//    in a hyphenated word only the first part is capitalised (Add-ons, Made-to-order).
const KEEP = new Set(['e.g.', 'e.g', 'i.e.', 'i.e', 'etc.', 'km', 'kg', 'cm', 'mm', 'ml', 'px']);
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with']);
const SENTINEL = '\u0001';
export const MAX_TITLE_WORDS = 6;

export function titleCase(text) {
  if (typeof text !== 'string' || text === '') return text;
  const trimmed = text.trim();
  if (/[.?!:]$/.test(trimmed)) return text; // a sentence (or a "Label:"): as written
  if (/^please fill in\b/i.test(trimmed)) return text; // the checkout's missing-boxes message is a sentence
  const holders = [];
  const masked = text.replace(/\{\{[^}]*\}\}/g, (m) => {
    holders.push(m);
    return `${SENTINEL}${holders.length - 1}${SENTINEL}`;
  });
  const tokens = masked.split(/(\s+)/);
  const wordIdx = tokens.map((t, i) => (t && !/^\s+$/.test(t) ? i : -1)).filter((i) => i >= 0);
  if (wordIdx.length > MAX_TITLE_WORDS) return text; // long text: as written
  const first = wordIdx[0];
  const last = wordIdx[wordIdx.length - 1];

  const out = tokens
    .map((token, i) => {
      if (!token || /^\s+$/.test(token)) return token;
      const bare = token.toLowerCase().replace(/[.,;:!?)"'”…]+$/g, '').replace(/^[("'“\[«]+/, '');
      if (KEEP.has(bare) || KEEP.has(token.toLowerCase())) return token;
      if (/:\/\/|@|^www\./i.test(token)) return token;
      const m = token.match(/^([("'“\[«]*)([a-z])(.*)$/s);
      if (!m) return token;
      if (/^[a-z]*[A-Z]/.test(m[2] + m[3])) return token; // camelCase / mixed: iPhone, eBay
      if (SMALL.has(bare) && i !== first && !(i === last && bare.length >= 3)) return token;
      return m[1] + m[2].toUpperCase() + m[3];
    })
    .join('');
  return out.replace(new RegExp(`${SENTINEL}(\\d+)${SENTINEL}`, 'g'), (_, i) => holders[Number(i)]);
}

export function titleCaseResources(value) {
  if (typeof value === 'string') return titleCase(value);
  if (Array.isArray(value)) return value.map(titleCaseResources);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, titleCaseResources(v)]));
  return value;
}
