import { auth } from './config';

// Talks to /api/order-counter. The server checks that you are the OWNER of the shop.
async function call(body) {
  try {
    const token = await auth.currentUser?.getIdToken();
    const response = await fetch('/api/order-counter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { ok: false, error: 'SERVER' };
  }
}

export const getOrderCounter = () => call({ action: 'status' });
export const resetOrderCounter = (start) => call({ action: 'reset', start });
