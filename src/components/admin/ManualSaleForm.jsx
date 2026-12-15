import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatPrice } from '../../utils/format';
import {
  PAYMENT_METHODS, SOURCE_KEYS, blankLine, blankSale, buildSalePayload, missingCountedOption,
  pickableOptions, saleProblem, saleTotals, stockHint, suggestedPrice, lineAmount,
} from '../../utils/manualSale';
import { recordManualSale } from '../../firebase/manualSale.service';

const input = 'w-full rounded border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none focus-visible:border-brass';
const label = 'mb-1 block text-xs font-medium text-ink-soft';
const pick = (obj, language) => (obj && (obj[language] || obj.en)) || '';

// "Add sale": writes down a sale made outside the website (WhatsApp, Instagram, in person ...).
// The server saves it as a delivered order, takes stock off when the product counts stock, and adds it to the reports.
export default function ManualSaleForm({ products = [], knownSources = [], language = 'en', onSaved, onCancel, now }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => blankSale(now));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const sellable = useMemo(
    () => products.filter((p) => p.deleted !== true).sort((a, b) => pick(a.name, language).localeCompare(pick(b.name, language))),
    [products, language]
  );
  const productOf = (id) => products.find((p) => p.id === id);
  const totals = saleTotals(form);

  function setLine(index, patch) {
    setForm((f) => ({ ...f, lines: f.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) }));
  }
  function chooseProduct(index, productId) {
    const p = productOf(productId);
    setLine(index, { productId, selections: {}, unitPrice: p ? suggestedPrice(p, {}) : '', priceTouched: false });
  }
  function chooseValue(index, line, option, valueId) {
    const selections = { ...line.selections, [option.id]: valueId };
    const p = productOf(line.productId);
    setLine(index, { selections, ...(line.priceTouched ? {} : { unitPrice: suggestedPrice(p, selections) }) });
  }

  async function save() {
    const problem = saleProblem(form, products);
    if (problem) return setError(t(`manualSale.err.${problem}`, { defaultValue: t('manualSale.err.SERVER') }));
    setBusy(true);
    setError('');
    const result = await recordManualSale(buildSalePayload(form));
    setBusy(false);
    if (result?.ok) return onSaved?.(result);
    const meta = result?.meta || {};
    setError(
      t(`manualSale.err.${result?.error}`, {
        defaultValue: t('manualSale.err.SERVER'),
        name: meta.name || '',
        n: meta.stock ?? 0,
        option: pick(meta.customLabel, language),
      })
    );
  }

  const sources = [...new Set([...SOURCE_KEYS.map((k) => t(`manualSale.sources.${k}`)), ...knownSources])];

  return (
    <section className="mb-8 rounded-md border border-brass/40 bg-white p-4 sm:p-5" aria-label={t('manualSale.title')}>
      <h2 className="font-display text-lg font-medium">{t('manualSale.title')}</h2>
      <p className="mt-1 text-sm text-ink-soft">{t('manualSale.intro')}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <label className={label} htmlFor="sale-date">{t('manualSale.date')}</label>
          <input id="sale-date" type="date" className={input} value={form.soldAt} onChange={(e) => set({ soldAt: e.target.value })} />
        </div>
        <div>
          <label className={label} htmlFor="sale-source">{t('manualSale.source')}</label>
          <input id="sale-source" list="sale-sources" maxLength={40} className={input} value={form.source} placeholder={t('manualSale.sources.whatsapp')} onChange={(e) => set({ source: e.target.value })} />
          <datalist id="sale-sources">{sources.map((s) => <option key={s} value={s} />)}</datalist>
          <p className="mt-1 text-xs text-ink-faint">{t('manualSale.sourceHint')}</p>
        </div>
        <div>
          <label className={label} htmlFor="sale-pay">{t('manualSale.payment')}</label>
          <select id="sale-pay" className={input} value={form.payment} onChange={(e) => set({ payment: e.target.value })}>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`manualSale.pay_${m}`)}</option>)}
          </select>
        </div>
      </div>

      <h3 className="mt-5 text-sm font-medium text-ink">{t('manualSale.items')}</h3>
      <div className="mt-2 space-y-3">
        {form.lines.map((line, index) => {
          const product = productOf(line.productId);
          const hint = stockHint(product, line.selections);
          const missing = product ? missingCountedOption(product, line.selections) : null;
          return (
            <div key={index} className="rounded border border-ink/10 bg-paper-soft p-3">
              <div className="grid gap-3 sm:grid-cols-6">
                {line.kind === 'free' ? (
                  <div className="sm:col-span-3">
                    <label className={label}>{t('manualSale.itemName')}</label>
                    <input className={input} maxLength={120} value={line.name} onChange={(e) => setLine(index, { name: e.target.value })} />
                  </div>
                ) : (
                  <div className="sm:col-span-3">
                    <label className={label}>{t('manualSale.product')}</label>
                    <select className={input} value={line.productId} onChange={(e) => chooseProduct(index, e.target.value)}>
                      <option value="">{t('manualSale.chooseProduct')}</option>
                      {sellable.map((p) => <option key={p.id} value={p.id}>{pick(p.name, language)}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <label className={label}>{t('manualSale.quantity')}</label>
                  <input type="number" min="1" step="1" inputMode="numeric" className={input} value={line.quantity} onChange={(e) => setLine(index, { quantity: e.target.value })} />
                </div>
                <div>
                  <label className={label}>{t('manualSale.price')}</label>
                  <input type="number" min="0" step="0.01" inputMode="decimal" className={input} value={line.unitPrice} onChange={(e) => setLine(index, { unitPrice: e.target.value, priceTouched: true })} />
                </div>
                <div className="flex items-end justify-between gap-2">
                  <p className="pb-2 text-sm font-medium text-ink">{formatPrice(lineAmount(line), language)}</p>
                  {form.lines.length > 1 && (
                    <button type="button" onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, i) => i !== index) }))} className="pb-2 text-xs text-rust hover:underline">
                      {t('manualSale.remove')}
                    </button>
                  )}
                </div>
              </div>

              {line.kind === 'free' && (
                <div className="mt-3 max-w-xs">
                  <label className={label}>{t('manualSale.cost')}</label>
                  <input type="number" min="0" step="0.01" inputMode="decimal" className={input} value={line.unitCost} onChange={(e) => setLine(index, { unitCost: e.target.value })} />
                </div>
              )}

              {product && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  {pickableOptions(product, line.selections).map((option) => (
                    <div key={option.id} className="min-w-[10rem]">
                      <label className={label}>{pick(option.label, language)}</label>
                      <select className={input} value={line.selections[option.id] || ''} onChange={(e) => chooseValue(index, line, option, e.target.value)}>
                        <option value="">{t('manualSale.chooseOption')}</option>
                        {(option.values || []).map((v) => <option key={v.id} value={v.id}>{pick(v.label, language)}</option>)}
                      </select>
                    </div>
                  ))}
                  <p className={'pb-2 text-xs ' + (hint.kind === 'left' && hint.n < Number(line.quantity) ? 'text-rust' : 'text-ink-faint')}>
                    {hint.kind === 'made' && t('manualSale.madeToOrder')}
                    {hint.kind === 'left' && (hint.n > 0 ? t('manualSale.inStock', { n: hint.n }) : t('manualSale.soldOut'))}
                    {hint.kind === 'unknown' && missing && t('manualSale.pickToSeeStock')}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <button type="button" onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, blankLine('product')] }))} className="text-brass hover:underline">{t('manualSale.addProduct')}</button>
        <button type="button" onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, blankLine('free')] }))} className="text-brass hover:underline">{t('manualSale.addFree')}</button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label}>{t('manualSale.customerName')}</label>
          <input className={input} maxLength={80} value={form.customerName} onChange={(e) => set({ customerName: e.target.value })} />
        </div>
        <div>
          <label className={label}>{t('manualSale.customerPhone')}</label>
          <input className={input} maxLength={30} inputMode="tel" value={form.customerPhone} onChange={(e) => set({ customerPhone: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label className={label}>{t('manualSale.notes')}</label>
          <textarea className={input} rows={2} maxLength={300} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
          <p className="mt-1 text-xs text-ink-faint">{t('manualSale.notesHint')}</p>
        </div>
        <div>
          <label className={label}>{t('manualSale.discount')}</label>
          <input type="number" min="0" step="0.01" inputMode="decimal" className={input} value={form.discount} onChange={(e) => set({ discount: e.target.value })} />
        </div>
        <div>
          <label className={label}>{t('manualSale.delivery')}</label>
          <input type="number" min="0" step="0.01" inputMode="decimal" className={input} value={form.shipping} onChange={(e) => set({ shipping: e.target.value })} />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 pt-4">
        <p className="text-sm text-ink-soft">
          {t('manualSale.total')}: <span className="text-lg font-semibold text-ink">{formatPrice(totals.total, language)}</span>
        </p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={onCancel} className="rounded border border-ink/15 px-4 py-2 text-sm text-ink-soft hover:border-brass hover:text-brass">{t('manualSale.cancel')}</button>
          <button type="button" onClick={save} disabled={busy} className="rounded bg-ink px-5 py-2 text-sm text-paper disabled:opacity-60">
            {busy ? t('manualSale.saving') : t('manualSale.save')}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rust">{error}</p>}
    </section>
  );
}
