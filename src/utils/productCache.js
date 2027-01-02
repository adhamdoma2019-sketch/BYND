// Update 88: products this visit has already downloaded, so the product page can show its title at
// once and check for changes in the background. Memory only: a reload starts empty. The server
// still decides the price and the stock when the order is placed.
const FRESH_MS = 5 * 60 * 1000;
const seen = new Map();

export function rememberProducts(list, now = Date.now()) {
  (list || []).forEach((p) => p?.id && seen.set(p.id, { product: p, at: now }));
}

export function forgetProduct(id) {
  seen.delete(id);
}

// The remembered product, only if it belongs to this shop, can still be shown and is recent.
export function cachedProduct(id, tenantId, now = Date.now()) {
  const hit = seen.get(id);
  if (!hit || now - hit.at > FRESH_MS) return null;
  const p = hit.product;
  return p.tenantId === tenantId && p.isActive === true && p.deleted !== true ? p : null;
}
