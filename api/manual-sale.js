// Admin-only: record a sale made OUTSIDE the website (WhatsApp, Instagram, in person ...).
// Owners and managers only; the server checks the caller's login token (see api/_lib/manualSale.js).

import { getAuth } from 'firebase-admin/auth';
import { getDb } from './_lib/db.js';
import { OrderError } from './_lib/errors.js';
import { runManualSale } from './_lib/manualSale.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'METHOD' });
  }
  try {
    const result = await runManualSale({
      db: getDb(),
      auth: getAuth(),
      authorization: req.headers.authorization || '',
      body: req.body,
    });
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof OrderError) {
      return res.status(err.status).json({ ok: false, error: err.code, message: err.message, ...(err.meta ? { meta: err.meta } : {}) });
    }
    console.error('manual-sale function failed');
    return res.status(500).json({ ok: false, error: 'SERVER' });
  }
}
