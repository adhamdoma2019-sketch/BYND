// Sales made OUTSIDE the website (WhatsApp, Instagram, in person ...): the pure helpers for the
// "Add sale" form and for showing / counting those sales. The server (api/_lib/manualSale.js) is the real
// gate: it checks everything again, so nothing here can change what is saved.

import { visibleOptions } from './productOptions.js';
import { countedOptions, isOptionCounted, leftForSelections } from './optionStock.js';
import { calcProfit } from './profit.js';

export const PAYMENT_METHODS = ['cash', 'transfer', 'other'];
// Suggestions for "where did the sale come from?" (the shop can also type its own).
export const SOURCE_KEYS = ['whatsapp', 'instagram', 'facebook', 'inPerson', 'event', 'phone', 'other'];

const num = (v) => {
  const x = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(x) ? x : NaN;
};
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const todayLocal = (now = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
};

export const blankLine = (kind = 'product') => ({ kind, productId: '', name: '', quantity: '1', unitPrice: '', unitCost: '', selections: {}, priceTouched: false });
export const blankSale = (now = new Date()) => ({
  soldAt: todayLocal(now), source: '', payment: 'cash', customerName: '', customerPhone: '', notes: '',
  discount: '', shipping: '', lines: [blankLine('product')],
});

// The colour / choice lists the team can pick for a product line (custom texts go in the notes).
export function pickableOptions(product, selections) {
  if (!product) return [];
  return visibleOptions(product, selections || {}).filter((o) => o.type === 'color' || o.type === 'choice');
}

// The normal shop price of the chosen colours / choices (the team may type another price).
export function suggestedPrice(product, selections) {
  if (!product) return '';
  let price = Number(product.price) || 0;
  for (const o of pickableOptions(product, selections)) {
    const value = (o.values || []).find((v) => v.id === selections?.[o.id]);
    if (value) price += Number(value.priceDelta) || 0;
  }
  return String(round2(price));
}

// How many are left, as a short hint: { kind: 'made' | 'left' | 'unknown', n }
export function stockHint(product, selections) {
  if (!product) return { kind: 'unknown' };
  if (product.isPreorder === true) return { kind: 'made' };
  if (isOptionCounted(product)) {
    const left = leftForSelections(product, selections || {});
    return left === null ? { kind: 'unknown' } : { kind: 'left', n: left };
  }
  return { kind: 'left', n: Number(product.stock) || 0 };
}

// Counted colours / choices the team still has to pick for this line (the server refuses without them).
export function missingCountedOption(product, selections) {
  if (!product || product.isPreorder === true) return null;
  return countedOptions(product).find((o) => !selections?.[o.id]) || null;
}

export function lineAmount(line) {
  const q = Number(line.quantity);
  const p = num(line.unitPrice);
  return Number.isFinite(q) && Number.isFinite(p) ? round2(q * p) : 0;
}

export function saleTotals(form) {
  const subtotal = round2((form.lines || []).reduce((s, l) => s + lineAmount(l), 0));
  const discount = num(form.discount) || 0;
  const delivery = num(form.shipping) || 0;
  return { subtotal, discount, delivery, total: round2(Math.max(subtotal - discount + delivery, 0)) };
}

// What the browser sends. Empty boxes are left out (the server uses its own defaults).
export function buildSalePayload(form) {
  const clean = (v) => String(v ?? '').trim();
  const items = (form.lines || []).map((l) => {
    const base = { quantity: Number(l.quantity) };
    if (clean(l.unitPrice) !== '') base.unitPrice = num(l.unitPrice);
    if (clean(l.unitCost) !== '') base.unitCost = num(l.unitCost);
    if (l.kind === 'free') return { ...base, name: clean(l.name) };
    return { ...base, productId: l.productId, selections: l.selections || {} };
  });
  return {
    source: clean(form.source),
    paymentMethod: form.payment,
    soldAt: form.soldAt,
    customer: { name: clean(form.customerName), phone: clean(form.customerPhone) },
    notes: clean(form.notes),
    discount: clean(form.discount) === '' ? 0 : num(form.discount),
    shippingFee: clean(form.shipping) === '' ? 0 : num(form.shipping),
    items,
  };
}

// A short list of what is wrong BEFORE asking the server (the server still checks everything).
export function saleProblem(form, products = []) {
  const lines = form.lines || [];
  if (lines.length === 0) return 'EMPTY_SALE';
  if (!form.soldAt) return 'BAD_DATE';
  for (const l of lines) {
    const q = Number(l.quantity);
    if (!Number.isInteger(q) || q < 1) return 'BAD_ITEM';
    if (l.kind === 'free') {
      if (!String(l.name).trim()) return 'BAD_ITEM';
      if (!Number.isFinite(num(l.unitPrice)) || num(l.unitPrice) < 0) return 'BAD_AMOUNT';
    } else {
      const product = products.find((p) => p.id === l.productId);
      if (!product) return 'NO_PRODUCT';
      if (String(l.unitPrice).trim() !== '' && (!Number.isFinite(num(l.unitPrice)) || num(l.unitPrice) < 0)) return 'BAD_AMOUNT';
      if (missingCountedOption(product, l.selections)) return 'BAD_OPTION';
    }
  }
  const totals = saleTotals(form);
  if (totals.discount < 0 || totals.discount > totals.subtotal) return 'BAD_AMOUNT';
  return '';
}

// ---- showing and counting those sales ----
export const isOutsideSale = (order) => order?.manual === true;
export const saleSource = (order) => (order?.manual === true ? String(order.source || '') : '');

// Sources the shop already used (suggested again, newest first, no duplicates).
export function usedSources(orders) {
  const seen = new Map();
  for (const o of orders || []) {
    const s = saleSource(o).trim();
    if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s);
  }
  return [...seen.values()];
}

// Delivered sales of a period, split into the website and "outside the website".
export function revenueBySource(orders, period = 'all', now = new Date()) {
  const outside = (orders || []).filter(isOutsideSale);
  const web = (orders || []).filter((o) => !isOutsideSale(o));
  const o = calcProfit(outside, [], period, now);
  const w = calcProfit(web, [], period, now);
  return { website: w.revenue, outside: o.revenue, outsideCount: o.deliveredCount, websiteCount: w.deliveredCount, hasOutside: outside.length > 0 };
}
