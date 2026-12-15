import { auth } from './config';

// Talks to /api/manual-sale. The server checks that you are an owner or a manager of the shop.
export async function recordManualSale(payload) {
  const token = await auth.currentUser?.getIdToken();
  let response;
  try {
    response = await fetch('/api/manual-sale', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, error: 'NETWORK' };
  }
  return response.json().catch(() => ({ ok: false, error: 'SERVER' }));
}
