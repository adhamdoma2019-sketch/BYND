// Update 64: a new-orders marker in the admin. Telegram can fail (or the phone is off), and then
// nobody is told about an order, so the admin itself remembers when the owner last looked at the
// orders and shows how many came after that. Stored in the browser only (no new secret, no server).
export const ordersSeenKey = (tenantId) => `ordersSeen:${tenantId || 'shop'}`;

export function readOrdersSeen(tenantId) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const n = Number(window.localStorage.getItem(ordersSeenKey(tenantId)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function markOrdersSeen(tenantId, when = Date.now()) {
  try {
    window.localStorage.setItem(ordersSeenKey(tenantId), String(when));
  } catch {
    // not important: the marker just stays as it was
  }
}

// Firestore saves createdAt as { seconds } (sometimes as a real Date in tests).
export function orderTime(order) {
  const at = order?.createdAt;
  if (!at) return 0;
  if (typeof at === 'number') return at;
  if (at.seconds) return at.seconds * 1000;
  const parsed = new Date(at).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

// Orders the owner has not seen yet: placed after the last visit to the orders screen.
// Sales recorded by hand are not "waiting for you", so they are left out.
// seenAt = 0 means the owner has never opened the orders screen: everything counts as new.
export function newOrderIds(orders, seenAt) {
  return (Array.isArray(orders) ? orders : [])
    .filter((o) => !o.manual && orderTime(o) > seenAt)
    .map((o) => o.id);
}

export const countNewOrders = (orders, seenAt) => newOrderIds(orders, seenAt).length;
