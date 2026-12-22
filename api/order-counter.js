// Owner-only: see and restart the order-number counter (after the test orders were deleted).
import { getAuth } from 'firebase-admin/auth';
import { getDb } from './_lib/db.js';
import { OrderError } from './_lib/errors.js';
import { authenticate } from './_lib/team.js';
import { counterStatus, resetCounter } from './_lib/orderCounter.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'METHOD' });
  }
  try {
    const db = getDb();
    const auth = getAuth();
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const header = req.headers.authorization || '';
    const idToken = header.startsWith('Bearer ') ? header.slice(7) : '';
    const actor = await authenticate({ auth, db, idToken });
    if (actor.role !== 'owner') throw new OrderError(403, 'FORBIDDEN', 'Only the owner can do this.');

    let result;
    if (body?.action === 'status') result = await counterStatus(db, actor.tenantId);
    else if (body?.action === 'reset') result = await resetCounter({ db, actor, start: body.start });
    else throw new OrderError(400, 'BAD_ACTION', 'Unknown action.');
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof OrderError) {
      return res.status(err.status).json({ ok: false, error: err.code, message: err.message, ...(err.meta || {}) });
    }
    if (err && err.status && err.code) {
      // errors thrown by the shared sign-in check (team.js fail())
      return res.status(err.status).json({ ok: false, error: err.code });
    }
    console.error('order-counter function failed');
    return res.status(500).json({ ok: false, error: 'SERVER' });
  }
}
