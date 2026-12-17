// Update 64: the thank-you page keeps the order it just showed, so a refresh (or coming back to
// the tab later) still shows the order number and the receipt instead of a bare "order placed".
//
// It is the customer's own browser and their own order, nothing is shared with anyone, and the
// data is replaced by the next order and dropped after a week.
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export const lastOrderKey = (shopId) => `lastOrder:${shopId || 'shop'}`;

// What the thank-you page needs, taken from the saved order the server returned.
export function orderSummary(state) {
  if (!state || !state.orderNumberLabel) return null;
  return {
    orderId: state.orderId || '',
    orderNumberLabel: state.orderNumberLabel,
    orderType: state.orderType || 'normal',
    totalAmount: state.totalAmount,
    receipt: state.receipt || null,
    walls: Array.isArray(state.walls) ? state.walls : [],
  };
}

export function saveLastOrder(shopId, state) {
  const summary = orderSummary(state);
  if (!summary) return null;
  try {
    window.localStorage.setItem(lastOrderKey(shopId), JSON.stringify({ ...summary, savedAt: Date.now() }));
  } catch {
    // private mode / full storage: the page still works, it just forgets after a refresh
  }
  return summary;
}

// Returns the last order of this shop, or null. Never throws: a broken or old entry is ignored.
export function readLastOrder(shopId, now = Date.now()) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(lastOrderKey(shopId));
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || !saved.orderNumberLabel) return null;
    if (saved.savedAt && now - Number(saved.savedAt) > KEEP_MS) return null;
    return orderSummary(saved);
  } catch {
    return null;
  }
}

export function clearLastOrder(shopId) {
  try {
    window.localStorage.removeItem(lastOrderKey(shopId));
  } catch {
    // nothing to do
  }
}
