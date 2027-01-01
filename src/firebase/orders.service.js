import { wallParts } from '../utils/wallOrder';
import {
  doc,
  collection,
  query,
  where,
  getDocs,
  updateDoc,
  arrayUnion,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from './config';
import { stockToRestoreDetailed, canReturnStatus } from '../utils/orderRules';
import { buildMovement } from '../utils/stock';
import { isOptionCounted, countedRows, derivedStock, applyDeltas, rowText } from '../utils/optionStock';

// The browser never calculates prices, discounts or shipping itself. It asks the
// secure server functions (api/quote.js, api/create-order.js), which look up
// the real prices, the shop's rules and the promo code.
async function callApi(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    // ignore: handled below
  }
  if (!response.ok) {
    // `code` and `meta` let the screen show the message in Arabic or English.
    const error = new Error(data.error || 'Request failed');
    error.code = data.code;
    error.meta = data.meta;
    throw error;
  }
  return data;
}

const cartLines = (items) =>
  items.map((i) => ({
    productId: i.productId,
    quantity: i.quantity,
    selections: i.selections || {},
  }));

// Place the order. Returns { orderId, orderNumber, orderNumberLabel, totalAmount, orderType }.
export function createOrder({ tenantId, customer, custom, items, zoneId, governorate, promoCode, website, orderToken }) {
  // lines of a planned wall carry their wallId; the walls themselves (pieces + colours) travel next to the lines
  const { lines, walls } = wallParts(items);
  return callApi('/api/create-order', {
    website: website || '', // hidden trap field: real customers never fill it in
    tenantId,
    customer,
    custom: custom || {},
    items: lines,
    walls,
    zoneId: zoneId || '',
    // Update 65: the governorate the customer chose. The server works out the delivery
    // area and its price from it, so a cheaper area cannot be sent instead.
    governorate: governorate || '',
    promoCode: promoCode || '',
    orderToken: orderToken || '', // one-time code: pressing again after a lost answer gives back the SAME order
  });
}

// "Track my order": the customer proves the order is theirs with the order number AND
// the phone number. Returns { orderNumberLabel, orderType, status, history[{status, timestamp}] }.
export function trackOrder({ tenantId, orderNumber, phone }) {
  return callApi('/api/track', { tenantId, orderNumber, phone });
}

// Price preview for the checkout page. Returns
// { subtotal, discount, shippingFee, total, promo, promoError, zoneProblem }.
export function getQuote({ tenantId, items, zoneId, governorate, promoCode }) {
  return callApi('/api/quote', {
    tenantId,
    items: cartLines(items),
    zoneId: zoneId || '',
    governorate: governorate || '',
    promoCode: promoCode || '',
  });
}

// Errors with a `code` so the screen can translate them.
function codedError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export async function listOrders(tenantId) {
  const q = query(
    collection(db, 'orders'),
    where('tenantId', '==', tenantId),
    where('deleted', '==', false)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.orderNumber || 0) - (a.orderNumber || 0));
}

export async function updateOrderStatus(orderId, newStatus) {
  await updateDoc(doc(db, 'orders', orderId), {
    status: newStatus,
    statusHistory: arrayUnion({
      status: newStatus,
      timestamp: new Date().toISOString(),
      updatedBy: 'partner',
    }),
    updatedAt: serverTimestamp(),
  });
}

// Puts the order's items back on the shelf (one total per product, never for preorder
// lines). Must be called inside a transaction, BEFORE any write of that transaction.
async function readStockToRestore(transaction, order) {
  const restore = stockToRestoreDetailed(order);
  const refs = restore.map((r) => doc(db, 'products', r.productId));
  const snaps = await Promise.all(refs.map((ref) => transaction.get(ref)));
  return restore.map((r, i) => ({
    productId: r.productId,
    ref: refs[i],
    snap: snaps[i],
    quantity: r.quantity,
    plainQuantity: r.plainQuantity,
    keys: r.keys,
    name: (order.items || []).find((it) => it.productId === r.productId)?.name,
  }));
}

// ctx = { type: 'cancel' | 'return', tenantId, orderId, orderLabel, actor }
// Besides the stock itself, a line is added to the stock history.
function writeStockBack(transaction, plan, ctx) {
  plan.forEach(({ productId, ref, snap, quantity, plainQuantity, keys, name }) => {
    if (!snap.exists()) return;
    const product = snap.data();
    const hasKeys = Object.keys(keys || {}).length > 0;
    let update;
    let delta = quantity;
    let stockAfter;
    let optionChanges = null;

    if (isOptionCounted(product)) {
      // Stock is counted per colour / option: give back to the same numbers the order took from.
      // (Lines that never recorded which numbers they used cannot be given back: skipped.)
      if (!hasKeys) return;
      const newMap = applyDeltas(product.optionStock, keys);
      stockAfter = derivedStock(product, newMap);
      delta = quantity - (plainQuantity || 0);
      const rows = countedRows(product);
      optionChanges = Object.keys(keys).map((key) => ({
        key,
        label: rowText(rows.find((r) => r.key === key) || { optionLabel: {}, valueLabel: { en: key } }),
        delta: keys[key],
        after: Number(newMap[key]) || 0,
      }));
      update = { stock: stockAfter, optionStock: newMap };
    } else {
      // One number for the whole product (also the case if the shop stopped counting by option).
      stockAfter = (Number(product.stock) || 0) + quantity;
      update = { stock: stockAfter };
    }

    transaction.update(ref, update);
    transaction.set(doc(collection(db, 'tenants', ctx.tenantId, 'stockMovements')), {
      ...buildMovement({
        tenantId: ctx.tenantId,
        productId,
        productName: name,
        type: ctx.type,
        delta,
        stockAfter,
        optionChanges,
        orderId: ctx.orderId,
        orderLabel: ctx.orderLabel,
        actor: ctx.actor,
      }),
      at: serverTimestamp(),
    });
  });
}

// The promo code document of an order, or null. Looked up with a query first: reading a
// missing promo document directly is refused by the rules and would block the cancel.
async function findPromoRef(order) {
  if (!order.promo?.code) return null;
  const found = await getDocs(
    query(
      collection(db, 'promoCodes'),
      where('tenantId', '==', order.tenantId),
      where('code', '==', order.promo.code)
    )
  );
  return found.docs.length ? doc(db, 'promoCodes', found.docs[0].id) : null;
}

const labelOf = (order) => order.orderNumberLabel || `#${order.orderNumber}`;

// Cancel an order that has not been delivered yet. Its items go back in stock.
export async function cancelOrder(orderId, actor) {
  const orderRef = doc(db, 'orders', orderId);

  await runTransaction(db, async (transaction) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists()) throw codedError('NOT_FOUND', 'Order not found.');

    const order = orderSnap.data();
    if (order.status === 'cancelled')
      throw codedError('ALREADY_CANCELLED', 'This order is already cancelled.');
    if (order.status === 'returned')
      throw codedError('ALREADY_RETURNED', 'This order was already returned.');
    if (order.status === 'delivered') {
      throw codedError(
        'ALREADY_DELIVERED',
        'This order was already delivered and cannot be cancelled.'
      );
    }

    const plan = await readStockToRestore(transaction, order);
    // every read before the first write (the look-up itself is not a transaction read)
    const promoRef = await findPromoRef(order);
    const promoSnap = promoRef ? await transaction.get(promoRef) : null;
    // The cancelled order gives its use of the promo code back.
    if (promoSnap?.exists()) {
      const used = Number(promoSnap.data().usedCount) || 0;
      if (used > 0) transaction.update(promoRef, { usedCount: used - 1 });
    }
    writeStockBack(transaction, plan, {
      type: 'cancel',
      tenantId: order.tenantId,
      orderId,
      orderLabel: labelOf(order),
      actor,
    });

    transaction.update(orderRef, {
      status: 'cancelled',
      statusHistory: arrayUnion({
        status: 'cancelled',
        timestamp: new Date().toISOString(),
        updatedBy: 'partner',
      }),
      updatedAt: serverTimestamp(),
    });
  });
}

// The parcel came back (refused, failed delivery, or sent back after delivery).
// `restock` = put the items back in stock (false if they are damaged or lost).
export async function returnOrder(orderId, { restock, actor }) {
  const orderRef = doc(db, 'orders', orderId);

  await runTransaction(db, async (transaction) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists()) throw codedError('NOT_FOUND', 'Order not found.');

    const order = orderSnap.data();
    if (order.status === 'returned')
      throw codedError('ALREADY_RETURNED', 'This order was already returned.');
    if (!canReturnStatus(order.status))
      throw codedError('NOT_RETURNABLE', 'Only a shipped or delivered order can be returned.');

    const plan = restock ? await readStockToRestore(transaction, order) : [];
    writeStockBack(transaction, plan, {
      type: 'return',
      tenantId: order.tenantId,
      orderId,
      orderLabel: labelOf(order),
      actor,
    });

    transaction.update(orderRef, {
      status: 'returned',
      statusHistory: arrayUnion({
        status: 'returned',
        timestamp: new Date().toISOString(),
        updatedBy: 'partner',
        restocked: Boolean(restock),
      }),
      updatedAt: serverTimestamp(),
    });
  });
}

// Only the four editable details are changed; the rest of the customer record
// (email, floor, landmark, ...) is kept.
export async function updateOrderCustomer(orderId, customer) {
  await updateDoc(doc(db, 'orders', orderId), {
    'customer.name': customer.name,
    'customer.phone': customer.phone,
    'customer.address': customer.address,
    'customer.notes': customer.notes,
    updatedAt: serverTimestamp(),
  });
}
