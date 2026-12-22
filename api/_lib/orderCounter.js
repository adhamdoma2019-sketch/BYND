// Update 74: the order-number counter (counters/<shop>.current = the LAST number used).
// The owner can start the numbering again AFTER deleting the test orders. This only moves the counter:
// it never touches an existing order, and it refuses a start number that an existing order already has
// (two orders must never share a number).
import { OrderError } from './errors.js';
import { writeAudit } from './audit.js';

export const FIRST_ORDER_NUMBER = 1001; // when the shop has no counter yet (same value as placeOrder / manualSale)
export const MAX_START_NUMBER = 999999;

export function cleanStartNumber(value) {
  const n = Number(String(value ?? '').trim());
  if (!Number.isInteger(n) || n < 1 || n > MAX_START_NUMBER) {
    throw new OrderError(400, 'BAD_NUMBER', 'Type a whole number from 1 to 999999.');
  }
  return n;
}

const prefixOf = (tenant, tenantId) => String(tenant?.orderPrefix || tenant?.slug || 'ORD').toUpperCase() || tenantId;

// What the screen shows: the next number, the highest number saved on an order now, how many orders exist.
export async function counterStatus(db, tenantId) {
  const [tenantSnap, counterSnap, ordersSnap] = await Promise.all([
    db.collection('tenants').doc(tenantId).get(),
    db.collection('counters').doc(tenantId).get(),
    db.collection('orders').where('tenantId', '==', tenantId).select('orderNumber').get(),
  ]);
  let highest = 0;
  ordersSnap.docs.forEach((d) => {
    const n = Number(d.data().orderNumber);
    if (Number.isFinite(n) && n > highest) highest = n;
  });
  const current = counterSnap.exists && Number.isFinite(Number(counterSnap.data().current))
    ? Number(counterSnap.data().current)
    : FIRST_ORDER_NUMBER - 1;
  const prefix = prefixOf(tenantSnap.exists ? tenantSnap.data() : null, tenantId);
  return { next: current + 1, current, highest, orders: ordersSnap.size, prefix, nextLabel: `${prefix}-${current + 1}` };
}

// The next order gets number `start`. Refused when an existing order has that number or a higher one.
export async function resetCounter({ db, actor, start }) {
  const first = cleanStartNumber(start);
  const before = await counterStatus(db, actor.tenantId);
  if (before.highest >= first) {
    throw new OrderError(409, 'NUMBER_IN_USE', 'Orders with this number or a higher one still exist.', { highest: before.highest });
  }
  const counterRef = db.collection('counters').doc(actor.tenantId);
  await db.runTransaction(async (tx) => {
    const [snap] = await tx.getAll(counterRef);
    const now = snap.exists && Number.isFinite(Number(snap.data().current)) ? Number(snap.data().current) : FIRST_ORDER_NUMBER - 1;
    // an order was placed while we were checking: stop, the owner can simply try again
    if (now !== before.current) throw new OrderError(409, 'BUSY', 'An order was just placed. Please try again.');
    tx.set(counterRef, { current: first - 1 }, { merge: true });
  });
  await writeAudit(db, actor.tenantId, actor, {
    action: 'orderCounter.reset',
    entityType: 'settings',
    entityId: actor.tenantId,
    entityLabel: `${before.prefix}-${first}`,
    changes: [{ field: 'nextOrderNumber', from: String(before.next), to: String(first) }],
  });
  return { ...(await counterStatus(db, actor.tenantId)) };
}
