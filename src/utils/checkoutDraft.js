// Update 78: what the customer already typed in the checkout survives a reload of the page (a phone that reloads the tab
// while the customer switches to another app, a refresh by mistake). It is kept ONLY in this browser tab (sessionStorage:
// gone when the tab is closed, never sent anywhere), it is removed as soon as the order is placed, and a browser without
// usable storage simply behaves as before.
const KEY = (shop) => `checkout-draft:${shop}`;
const clip = (v, n) => String(v ?? '').slice(0, n);

function store(storage) {
  try {
    return storage || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  } catch {
    return null;
  }
}

// What may be kept: only the known checkout boxes (plain short text), the shop's own extra answers, and the chosen area.
export function cleanDraft(raw, fieldKeys) {
  if (!raw || typeof raw !== 'object') return null;
  const form = {};
  for (const k of fieldKeys) if (typeof raw.form?.[k] === 'string' && raw.form[k].trim()) form[k] = clip(raw.form[k], 400);
  const custom = {};
  if (raw.custom && typeof raw.custom === 'object') {
    for (const [id, v] of Object.entries(raw.custom).slice(0, 20)) {
      if (typeof v === 'boolean') custom[clip(id, 60)] = v;
      else if (typeof v === 'string' && v.trim()) custom[clip(id, 60)] = clip(v, 400);
    }
  }
  const out = { form, custom, zoneId: clip(raw.zoneId, 80), governorate: clip(raw.governorate, 40) };
  const empty = Object.keys(form).length === 0 && Object.keys(custom).length === 0 && !out.zoneId && !out.governorate;
  return empty ? null : out;
}

export function loadCheckoutDraft(shop, fieldKeys, storage) {
  const s = store(storage);
  if (!s || !shop) return null;
  try {
    return cleanDraft(JSON.parse(s.getItem(KEY(shop)) || 'null'), fieldKeys);
  } catch {
    return null;
  }
}

export function saveCheckoutDraft(shop, data, fieldKeys, storage) {
  const s = store(storage);
  if (!s || !shop) return;
  try {
    const clean = cleanDraft(data, fieldKeys);
    if (clean) s.setItem(KEY(shop), JSON.stringify(clean));
    else s.removeItem(KEY(shop));
  } catch {
    /* storage full or blocked: nothing is kept, the page works as before */
  }
}

export function clearCheckoutDraft(shop, storage) {
  const s = store(storage);
  if (!s || !shop) return;
  try {
    s.removeItem(KEY(shop));
  } catch {
    /* ignore */
  }
}
