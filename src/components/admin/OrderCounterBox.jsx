import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getOrderCounter, resetOrderCounter } from '../../firebase/orderCounter.service';

// Update 74 (owner only, Admin > Settings > Checkout): shows the next order number and lets the owner start the
// numbering again after the test orders were deleted. Two steps (a confirmation) so it can never happen by accident.
export default function OrderCounterBox() {
  const { t } = useTranslation();
  const [status, setStatus] = useState(null); // { next, highest, orders, prefix, nextLabel }
  const [loadFailed, setLoadFailed] = useState(false);
  const [start, setStart] = useState('1');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  const load = useCallback(async () => {
    setLoadFailed(false);
    const r = await getOrderCounter();
    if (r.ok) setStatus(r);
    else setLoadFailed(true);
  }, []);
  useEffect(() => { load(); }, [load]);

  const startNumber = Number(start);
  const valid = Number.isInteger(startNumber) && startNumber >= 1 && startNumber <= 999999;
  const label = status ? `${status.prefix}-${valid ? startNumber : '…'}` : '';

  async function doReset() {
    setBusy(true);
    setMessage(null);
    const r = await resetOrderCounter(startNumber);
    setBusy(false);
    setConfirming(false);
    if (r.ok) {
      setStatus(r);
      setMessage({ ok: true, text: t('orderCounter.done', { label: r.nextLabel }) });
    } else {
      const key = ['NUMBER_IN_USE', 'BAD_NUMBER', 'FORBIDDEN', 'BUSY', 'AUTH'].includes(r.error) ? r.error : 'SERVER';
      setMessage({ ok: false, text: t(`orderCounter.err.${key}`, { n: r.highest }) });
    }
  }

  return (
    <div className="mt-8 rounded-md border border-ink/10 bg-paper-soft p-4" data-order-counter>
      <p className="text-sm font-medium">{t('orderCounter.title')}</p>
      <p className="mt-1 text-sm text-ink-soft">{t('orderCounter.help')}</p>

      {loadFailed && (
        <p className="mt-3 text-sm text-rust" role="alert">
          {t('orderCounter.loadFailed')}{' '}
          <button type="button" onClick={load} className="font-semibold underline">{t('common.retry')}</button>
        </p>
      )}
      {!status && !loadFailed && <p className="mt-3 text-sm text-ink-faint">{t('common.loading')}</p>}

      {status && (
        <>
          <p className="mt-3 text-sm" data-counter-next>{t('orderCounter.next', { label: status.nextLabel })}</p>
          <p className="text-xs text-ink-faint">
            {status.orders > 0 ? t('orderCounter.highest', { n: status.highest, count: status.orders }) : t('orderCounter.noOrders')}
          </p>

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="text-sm text-ink-soft">
              {t('orderCounter.startLabel')}
              <input
                type="number"
                min="1"
                max="999999"
                step="1"
                inputMode="numeric"
                value={start}
                onChange={(e) => { setStart(e.target.value); setConfirming(false); setMessage(null); }}
                className="mt-1 block w-40 rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
              />
            </label>
            {!confirming && (
              <button
                type="button"
                disabled={!valid || busy}
                onClick={() => { setConfirming(true); setMessage(null); }}
                className="min-h-[44px] rounded border border-ink/20 px-4 text-sm font-medium hover:border-brass disabled:opacity-50"
              >
                {t('orderCounter.reset')}
              </button>
            )}
          </div>

          {confirming && (
            <div className="mt-3 rounded border border-brass/40 bg-brass/10 p-3 text-sm" role="alertdialog" data-counter-confirm>
              <p>{t('orderCounter.confirm', { label })}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={busy} onClick={doReset} className="min-h-[44px] rounded bg-ink px-4 text-sm font-semibold text-paper disabled:opacity-50">
                  {busy ? t('common.loading') : t('orderCounter.confirmYes')}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="min-h-[44px] rounded border border-ink/20 px-4 text-sm">
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {message && (
        <p className={`mt-3 text-sm ${message.ok ? 'text-sage-dark' : 'text-rust'}`} role="status">{message.text}</p>
      )}
    </div>
  );
}
