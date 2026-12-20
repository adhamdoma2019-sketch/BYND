// Update 68: the example order number under "Track my order" follows the shop's own order prefix
// (the same rule the server uses to number orders: prefix, else the shop id), so BYNDMOVE shows
// "BYNDMOVE-1001" and not a fixed "BYND-1001".
export function orderNumberExample(tenant) {
  const prefix = String(tenant?.orderPrefix || tenant?.slug || 'ORD').toUpperCase();
  return `${prefix}-1001`;
}
