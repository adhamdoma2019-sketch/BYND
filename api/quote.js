// Vercel "serverless function": the checkout page calls /api/quote to show the
// customer subtotal, discount, shipping and total BEFORE they place the order.
// Nothing is saved here.

import { getDb } from './_lib/db.js';
import { validateInput, OrderError } from './_lib/placeOrder.js';
import { getQuote } from './_lib/quote.js';
import { clientIp, hashKey, hasRoom, countUse, LIMITS } from './_lib/rateLimit.js';

// Update 86: once an address is over its limit, this server copy remembers it and answers
// without touching the database at all (a loop must not keep using up the free daily reads).
const blockedUntil = new Map();
const BLOCK_MEMORY_MS = 10 * 60 * 1000;
const tooMany = () => new OrderError(429, 'RATE_LIMITED', 'Too many attempts. Please try again later.');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.', code: 'METHOD' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        throw new OrderError(400, 'BAD_REQUEST', 'Invalid request.');
      }
    }

    const ip = hashKey(clientIp(req));
    if ((blockedUntil.get(ip) || 0) > Date.now()) throw tooMany();

    // Same checks as a real order, except the customer's details (not needed yet).
    const input = validateInput({ ...body, customer: {} });
    const db = getDb();

    // Every preview counts against the visitor's connection (same shape as /api/track).
    const ipKey = `quote-ip-${ip}`;
    if (!(await hasRoom(db, ipKey, LIMITS.quoteIp))) {
      if (blockedUntil.size > 1000) blockedUntil.clear();
      blockedUntil.set(ip, Date.now() + BLOCK_MEMORY_MS);
      throw tooMany();
    }
    await countUse(db, ipKey, LIMITS.quoteIp);

    // Stops people from guessing promo codes: each check with a code is counted per connection.
    let promoBlocked = false;
    if (input.promoCode) {
      const key = `promo-ip-${ip}`;
      if (await hasRoom(db, key, LIMITS.promoIp)) {
        await countUse(db, key, LIMITS.promoIp);
      } else {
        promoBlocked = true;
        input.promoCode = ''; // the totals still work, just without the code
      }
    }

    const result = await getQuote(db, input);
    if (promoBlocked) result.promoError = { code: 'RATE_LIMITED' };
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof OrderError) {
      return res
        .status(err.status)
        .json({ error: err.message, code: err.code, meta: err.meta });
    }
    console.error('quote failed:', err);
    return res.status(500).json({ error: 'Could not calculate the total.', code: 'SERVER' });
  }
}
