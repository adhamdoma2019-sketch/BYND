// Update 79: every FIXED English text of the shop and the admin (labels, buttons, sentences) starts each word with a
// capital letter. It is done ONCE on the English text templates when the page loads, BEFORE names and numbers are put
// into them, so text the owner typed (product names, descriptions, headlines, banner copy) is never touched.
// The files en.json / ar.json are not changed. Arabic has no capitals and is not touched.
//
// Rules: the first letter of each word; {{placeholders}} are kept as they are; words that are not plain words are
// left alone (links, e-mail addresses, camelCase such as iPhone, words starting with a digit, e.g. / i.e.);
// in a hyphenated word only the first part is capitalised (Add-ons, Made-to-order).
const KEEP = new Set(['e.g.', 'e.g', 'i.e.', 'i.e', 'etc.', 'km', 'kg', 'cm', 'mm', 'ml', 'px']); // units stay as they are
const SENTINEL = '\u0001';

export function titleCase(text) {
  if (typeof text !== 'string' || text === '') return text;
  const holders = [];
  const masked = text.replace(/\{\{[^}]*\}\}/g, (m) => {
    holders.push(m);
    return `${SENTINEL}${holders.length - 1}${SENTINEL}`;
  });
  const out = masked
    .split(/(\s+)/)
    .map((token) => {
      if (!token || /^\s+$/.test(token)) return token;
      const bare = token.toLowerCase().replace(/[.,;:!?)"'”]+$/g, '');
      if (KEEP.has(bare) || KEEP.has(token.toLowerCase())) return token;
      if (/:\/\/|@|^www\./i.test(token)) return token;
      const m = token.match(/^([("'“\[«]*)([a-z])(.*)$/s);
      if (!m) return token;
      if (/^[a-z]*[A-Z]/.test(m[2] + m[3])) return token; // camelCase / mixed: iPhone, eBay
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
