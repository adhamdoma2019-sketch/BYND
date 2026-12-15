// A sale made OUTSIDE the website (WhatsApp, Instagram, in person, an event ...).
//
// The team writes it down so the dashboard, the profit report and the exports show ONE total for the
// whole business. It is saved as a normal order (same shape as a website order, status "delivered") plus
//   manual: true, source: "WhatsApp" (free text), paymentMethod, recordedBy.
// Orders are written ONLY by the server (the database rules refuse the browser), so this runs here.
// Who may call it: owners and managers (the server checks the caller's login token).
//
// Stock: a product that counts stock (or counts it per colour / option) loses the units sold, exactly like a
// website order, and a line is added to the stock history. Made-to-order products never touch stock.
// A line can also be a "free item" (no product in the shop): a name, a quantity, a price.

import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { OrderError } from './errors.js';
import { round2 } from './pricing.js';
import { SAFETY_MAX_QTY } from './quantityPrices.js';
import { cleanSelections, stripHidden, visibleOptions } from './options.js';
import { isOptionCounted, keysForSelections, countedRows, derivedStock, applyDeltas, rowText } from './optionStock.js';
import { authenticate } from './team.js';
import { writeAudit } from './audit.js';

export const MAX_LINES = 20;
export const MAX_PRICE = 1000000; // most one piece may cost
export const MAX_MONEY = 10000000; // most a discount / delivery charge may be
export const PAYMENT_METHODS = ['cash', 'transfer', 'other'];
const FIRST_ORDER_NUMBER = 1001;
const MAX_DAYS_BACK = 1100; // about three years

const bad = (code, message, meta) => new OrderError(400, code, message, meta);
const text = (v, max) => String(v ?? '').trim().slice(0, max);

function amount(value, field, { required = false, max = MAX_PRICE } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad('BAD_AMOUNT', `Please enter an amount: ${field}`, { field });
    return null;
  }
  const x = Number(value);
  if (!Number.isFinite(x) || x < 0 || x > max) throw bad('BAD_AMOUNT', `Please check the amount: ${field}`, { field });
  return round2(x);
}

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// The day the sale happened ("YYYY-MM-DD"). Empty = today. Not in the future, not older than ~3 years.
export function cleanSoldAt(value, now = new Date()) {
  const raw = text(value, 10);
  if (!raw) return dayKey(now);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!d || Number.isNaN(d.getTime()) || dayKey(d) !== raw) throw bad('BAD_DATE', 'Please check the date.');
  const tomorrow = new Date(now.getTime() + 86400000); // a little slack for time zones ahead of UTC
  if (raw > dayKey(tomorrow)) throw bad('BAD_DATE', 'The date cannot be in the future.');
  if (now.getTime() - d.getTime() > MAX_DAYS_BACK * 86400000) throw bad('BAD_DATE', 'That date is too old.');
  return raw;
}

// Checks the SHAPE of what the browser sent and returns a clean version.
export function validateManualSale(body, now = new Date()) {
  if (!body || typeof body !== 'object') throw bad('BAD_REQUEST', 'Invalid request.');
  if (!Array.isArray(body.items) || body.items.length === 0) throw bad('EMPTY_SALE', 'Add at least one item.');
  if (body.items.length > MAX_LINES) throw bad('BAD_ITEM', 'Too many different items.');

  const items = body.items.map((raw) => {
    const productId = text(raw?.productId, 100);
    const quantity = Number(raw?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > SAFETY_MAX_QTY) {
      throw bad('BAD_ITEM', 'Please check the quantity.');
    }
    const unitPrice = amount(raw?.unitPrice, 'price', { required: !productId });
    const unitCost = amount(raw?.unitCost, 'cost');
    if (!productId) {
      const name = text(raw?.name, 120);
      if (!name) throw bad('BAD_ITEM', 'Please write the name of the item.');
      return { productId: '', name, quantity, unitPrice, unitCost };
    }
    return { productId, quantity, unitPrice, unitCost, selections: cleanSelections(raw?.selections) };
  });

  const payment = PAYMENT_METHODS.includes(body.paymentMethod) ? body.paymentMethod : 'cash';
  return {
    source: text(body.source, 40) || 'Other',
    paymentMethod: payment,
    soldAt: cleanSoldAt(body.soldAt, now),
    customer: { name: text(body.customer?.name, 80), phone: text(body.customer?.phone, 30) },
    notes: text(body.notes, 300),
    discount: amount(body.discount, 'discount', { max: MAX_MONEY }) ?? 0,
    shippingFee: amount(body.shippingFee, 'delivery', { max: MAX_MONEY }) ?? 0,
    items,
  };
}

const labelOf = (o) => o.label || { en: o.id, ar: o.id };

// Saves the sale. `actor` = { uid, email, name, tenantId } (from the caller's login).
export async function recordManualSale(db, actor, input, now = new Date()) {
  const tenantId = actor.tenantId;
  const tenantRef = db.collection('tenants').doc(tenantId);
  const counterRef = db.collection('counters').doc(tenantId);
  const orderRef = db.collection('orders').doc();
  const productIds = [...new Set(input.items.map((i) => i.productId).filter(Boolean))];
  const productRefs = productIds.map((id) => db.collection('products').doc(id));
  const costRefs = productIds.map((id) => db.collection('productCosts').doc(id));
  const actorName = actor.name || actor.email || 'team';
  const today = dayKey(now);

  const result = await db.runTransaction(async (tx) => {
    const [tenantSnap, counterSnap, ...rest] = await tx.getAll(tenantRef, counterRef, ...productRefs, ...costRefs);
    if (!tenantSnap.exists) throw new OrderError(404, 'NO_SHOP', 'This shop is not available.');
    const tenant = tenantSnap.data();
    const productSnaps = rest.slice(0, productIds.length);
    const costSnaps = rest.slice(productIds.length);

    // The products used by this sale (any product of THIS shop that is not deleted; a hidden one is fine).
    const info = new Map();
    productIds.forEach((id, index) => {
      const product = productSnaps[index].exists ? productSnaps[index].data() : null;
      if (!product || product.tenantId !== tenantId || product.deleted === true) {
        throw new OrderError(404, 'UNAVAILABLE', 'One of the products was not found.');
      }
      const cost = costSnaps[index].exists && costSnaps[index].data().tenantId === tenantId ? costSnaps[index].data() : null;
      const stock = Number(product.stock) || 0;
      const isPreorder = product.isPreorder === true;
      info.set(id, {
        product, cost, index, isPreorder,
        backorder: product.backorder === true && !isPreorder,
        counted: !isPreorder && isOptionCounted(product),
        remaining: stock, optionLeft: { ...(product.optionStock || {}) }, optionDelta: {}, deducted: 0,
      });
    });

    const lines = input.items.map((item) => {
      if (!item.productId) {
        // A free item: no product in the shop, no stock.
        return {
          name: { en: item.name, ar: item.name },
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCost: item.unitCost,
          subtotal: round2(item.unitPrice * item.quantity),
          isPreorder: true, // "not taken from stock": nothing is put back if the sale is returned
          stockKeys: [],
          options: [],
          imageUrl: '',
          freeItem: true,
        };
      }
      const pi = info.get(item.productId);
      const { product, cost } = pi;
      const selections = stripHidden(product, item.selections);

      // The colour / choice picked for this line (only those two kinds are taken here; custom texts go in the note).
      const snapshot = [];
      let priceDelta = 0;
      let costDelta = 0;
      let imageUrl = '';
      for (const option of visibleOptions(product, selections)) {
        if (option.type !== 'color' && option.type !== 'choice') continue;
        const chosen = selections?.[option.id];
        if (typeof chosen !== 'string' || !chosen) continue;
        const value = (option.values || []).find((v) => v.id === chosen);
        if (!value) throw bad('BAD_OPTION', `Please check: ${labelOf(option).en}`, { customLabel: labelOf(option) });
        priceDelta += Number(value.priceDelta) || 0;
        costDelta += Number(cost?.optionCosts?.[`${option.id}.${value.id}`]) || 0;
        if (typeof value.imageUrl === 'string' && value.imageUrl) imageUrl = value.imageUrl;
        snapshot.push({
          id: option.id,
          label: labelOf(option),
          type: option.type,
          value: { en: value.label?.en || '', ar: value.label?.ar || value.label?.en || '' },
          ...(option.type === 'color' && value.color ? { color: value.color } : {}),
        });
      }

      // Stock: same rules as a website order.
      let madeToOrder = pi.isPreorder;
      let stockKeys = [];
      if (!pi.isPreorder) {
        const name = product.name?.en || 'this item';
        if (pi.counted) {
          const { keys, missing } = keysForSelections(product, selections);
          if (missing.length > 0) {
            throw bad('BAD_OPTION', `Please choose: ${labelOf(missing[0]).en}`, { customLabel: labelOf(missing[0]) });
          }
          const short = keys.find((k) => (Number(pi.optionLeft[k.key]) || 0) < item.quantity);
          if (!short) {
            for (const k of keys) {
              pi.optionLeft[k.key] = (Number(pi.optionLeft[k.key]) || 0) - item.quantity;
              pi.optionDelta[k.key] = (pi.optionDelta[k.key] || 0) - item.quantity;
            }
            pi.deducted += item.quantity;
            stockKeys = keys.map((k) => k.key);
          } else if (pi.backorder) {
            madeToOrder = true;
          } else {
            const left = Math.max(Number(pi.optionLeft[short.key]) || 0, 0);
            const what = `${name} (${short.value.label?.en || short.value.id})`;
            throw new OrderError(409, 'OUT_OF_STOCK', `Not enough stock of "${what}" (${left} left). Add stock first.`, { name: what, stock: left });
          }
        } else if (pi.remaining >= item.quantity) {
          pi.remaining -= item.quantity;
          pi.deducted += item.quantity;
        } else if (pi.backorder) {
          madeToOrder = true;
        } else {
          const left = Math.max(pi.remaining, 0);
          throw new OrderError(409, 'OUT_OF_STOCK', `Not enough stock of "${name}" (${left} left). Add stock first.`, { name, stock: left });
        }
      }

      // The price typed by the team wins (a discount or a special price); empty = the shop's normal price.
      const unitPrice = item.unitPrice ?? round2((Number(product.price) || 0) + priceDelta);
      const baseCost = cost && cost.costPrice !== null && cost.costPrice !== undefined && Number.isFinite(Number(cost.costPrice)) ? Number(cost.costPrice) : null;
      const unitCost = item.unitCost ?? (baseCost === null ? null : round2(baseCost + costDelta));

      return {
        productId: item.productId,
        name: product.name,
        quantity: item.quantity,
        unitPrice,
        unitCost,
        subtotal: round2(unitPrice * item.quantity),
        isPreorder: madeToOrder,
        ...(madeToOrder ? { madeStyle: product.preorderStyle === 'madeToOrder' ? 'madeToOrder' : 'preorder' } : {}),
        ...(madeToOrder && !pi.isPreorder ? { backorder: true } : {}),
        stockKeys,
        options: snapshot,
        imageUrl: imageUrl || product.imageUrl || '',
      };
    });

    const subtotal = round2(lines.reduce((s, l) => s + l.subtotal, 0));
    if (input.discount > subtotal) throw bad('BAD_AMOUNT', 'The discount is bigger than the sale.', { field: 'discount' });
    const total = round2(subtotal - input.discount + input.shippingFee);

    // Order number: the same sequence as website orders (never reused).
    const last = counterSnap.exists ? counterSnap.data().current : FIRST_ORDER_NUMBER - 1;
    const orderNumber = last + 1;
    const prefix = String(tenant.orderPrefix || tenant.slug || 'ORD').toUpperCase();
    const orderNumberLabel = `${prefix}-${orderNumber}`;

    // Writes (all-or-nothing). Stock goes down once per product, with a line in the stock history.
    for (const [id, pi] of info) {
      if (pi.isPreorder || pi.deducted === 0) continue;
      let stockAfter = pi.remaining;
      const update = { updatedAt: FieldValue.serverTimestamp() };
      let optionChanges = null;
      if (pi.counted) {
        const newMap = applyDeltas(pi.product.optionStock, pi.optionDelta);
        stockAfter = derivedStock(pi.product, newMap);
        update.optionStock = newMap;
        const rows = countedRows(pi.product);
        optionChanges = Object.entries(pi.optionDelta).map(([key, delta]) => ({
          key,
          label: rowText(rows.find((r) => r.key === key) || { optionLabel: {}, valueLabel: { en: key } }),
          delta,
          after: Number(newMap[key]) || 0,
        }));
      }
      update.stock = stockAfter;
      tx.update(productRefs[pi.index], update);
      tx.set(db.collection('tenants').doc(tenantId).collection('stockMovements').doc(), {
        tenantId,
        productId: id,
        productName: pi.product.name || {},
        type: 'sale',
        delta: -pi.deducted,
        stockAfter,
        ...(optionChanges ? { optionChanges } : {}),
        unitCost: null,
        totalCost: null,
        note: `Sale outside the website: ${input.source}`,
        orderId: orderRef.id,
        orderLabel: orderNumberLabel,
        actorUid: actor.uid,
        actorName,
        at: FieldValue.serverTimestamp(),
      });
    }

    // A sale from today is stamped "now"; an earlier day is stamped at midday of that day,
    // so the reports count it in the right month.
    const sameDay = input.soldAt === today;
    const stampIso = sameDay ? now.toISOString() : `${input.soldAt}T12:00:00.000Z`;
    const when = sameDay ? FieldValue.serverTimestamp() : Timestamp.fromDate(new Date(stampIso));

    const orderDoc = {
      tenantId,
      orderNumber,
      orderNumberLabel,
      orderType: 'normal',
      customer: {
        name: input.customer.name,
        phone: input.customer.phone,
        address: '',
        ...(input.notes ? { notes: input.notes } : {}),
      },
      customFields: [],
      items: lines.map(({ freeItem, ...line }) => line),
      subtotal,
      discount: input.discount,
      promo: null,
      shipping: input.shippingFee > 0 ? { zoneId: '', zoneName: { en: 'Delivery', ar: 'توصيل' }, fee: input.shippingFee } : null,
      shippingFee: input.shippingFee,
      totalAmount: total,
      paymentMethod: input.paymentMethod,
      // ---- what marks it as a sale made outside the website ----
      manual: true,
      source: input.source,
      soldAt: input.soldAt,
      recordedBy: { uid: actor.uid, name: actorName },
      recordedAt: FieldValue.serverTimestamp(),
      // ----
      status: 'delivered',
      statusHistory: [{ status: 'delivered', timestamp: stampIso, updatedBy: actorName }],
      deleted: false,
      createdAt: when,
      updatedAt: FieldValue.serverTimestamp(),
    };
    tx.set(orderRef, orderDoc);
    tx.set(counterRef, { current: orderNumber }, { merge: true });
    return { orderId: orderRef.id, orderNumber, orderNumberLabel, totalAmount: total };
  });

  await writeAudit(db, tenantId, actor, {
    action: 'order.manual',
    entityType: 'order',
    entityId: result.orderId,
    entityLabel: result.orderNumberLabel,
    changes: [
      { field: 'source', from: null, to: input.source },
      { field: 'total', from: null, to: String(result.totalAmount) },
    ],
  });
  return result;
}

// What the API function does: who is calling -> may they -> check the input -> save.
export async function runManualSale({ db, auth, authorization = '', body, now = new Date() }) {
  const idToken = String(authorization).startsWith('Bearer ') ? String(authorization).slice(7) : '';
  const actor = await authenticate({ auth, db, idToken });
  if (actor.role !== 'owner' && actor.role !== 'manager') {
    throw new OrderError(403, 'FORBIDDEN', 'Only owners and managers can record sales.');
  }
  let parsed = body;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch { parsed = {}; }
  }
  const input = validateManualSale(parsed, now);
  return recordManualSale(db, actor, input, now); // the shop always comes from the LOGIN, never from the request
}
