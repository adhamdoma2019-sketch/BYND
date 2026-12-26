import { useTranslation } from 'react-i18next';
import { useLanguage } from '../../context/LanguageContext';
import { formatPrice } from '../../utils/format';

// Update 69: "Choose your colours and quantities". One row per colour (swatch, name, - n +), the customer sets
// how many pieces of EACH colour in one go, then adds everything to the cart with one button.
// It only draws and reports: the page works out prices, limits and the cart lines (wallLines).
//   counts   { colourId: number }       limitOf(id) = most pieces of that colour (Infinity = no limit)
//   room     = how many more pieces the whole order may still take
//   leftOf   = (id) => pieces left, or null when this colour list does not count stock
export default function ColourQuantities({
  option,
  counts,
  onSet,
  limitOf,
  room,
  leftOf = null,
  backorder = false,
  total,
  totalText,
  addsToCart = false,
  warning = '',
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const nameOf = (v) => v.label?.[language] || v.label?.en || '';
  const values = option.values || [];

  return (
    <div id="colour-mix" data-colour-quantities className={'scroll-mt-24 ' + (warning ? 'rounded border border-rust/60 p-2' : '')}>
      <p className="text-sm font-medium">{t('mix.title')}</p>
      <p className="mt-1 text-xs text-ink-soft">{t('mix.hint')}</p>

      <ul className="mt-3 divide-y divide-ink/10 rounded-md border border-ink/10">
        {values.map((v) => {
          const n = counts[v.id] || 0;
          const gone = leftOf !== null && leftOf(v.id) <= 0;
          const blocked = gone && !backorder;
          const limit = blocked ? 0 : limitOf(v.id);
          const canMore = n < limit && room > 0;
          const extra = Number(v.priceDelta) > 0 ? ` (+${formatPrice(v.priceDelta, language)})` : '';
          const label = nameOf(v);
          const set = (next) => onSet(v.id, Math.max(0, Math.min(next, n + room, Number.isFinite(limit) ? limit : next)));
          return (
            <li key={v.id} className={'flex items-center gap-3 px-3 py-2 ' + (blocked ? 'opacity-60' : '')} data-colour-row>
              <span
                aria-hidden="true"
                className="inline-block h-8 w-8 shrink-0 rounded-full border border-ink/30"
                style={{ backgroundColor: v.color || '#999999' }}
              />
              <span className="min-w-0 flex-1 text-sm">
                <span className={'block ' + (blocked ? 'line-through' : '')}>
                  <bdi>{label}</bdi>
                  {extra}
                </span>
                {gone && (
                  <span className="block text-xs text-ink-faint">
                    {t(backorder ? 'storefront.madeToOrderShort' : 'storefront.soldOutShort')}
                  </span>
                )}
                {!gone && Number.isFinite(limit) && n >= limit && (
                  <span className="block text-xs text-brass-dark">{t('wall.colourLimit', { n: limit })}</span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => set(n - 1)}
                  disabled={n <= 0}
                  aria-label={t('mix.remove', { name: label })}
                  className="h-11 w-11 rounded border border-ink/15 text-lg hover:border-brass disabled:opacity-40"
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={n}
                  disabled={blocked}
                  onChange={(e) => {
                    const x = parseInt(e.target.value, 10);
                    set(Number.isInteger(x) && x > 0 ? x : 0);
                  }}
                  onFocus={(e) => e.target.select()}
                  aria-label={t('mix.quantityOf', { name: label })}
                  className="h-11 w-14 rounded border border-ink/15 bg-transparent text-center text-lg outline-none focus-visible:border-brass disabled:opacity-40"
                />
                <button
                  type="button"
                  onClick={() => set(n + 1)}
                  disabled={blocked || !canMore}
                  aria-label={t('mix.add', { name: label })}
                  className="h-11 w-11 rounded border border-ink/15 text-lg hover:border-brass disabled:opacity-40"
                >
                  +
                </button>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex items-baseline justify-between gap-3 text-sm" data-colour-summary>
        <span className="text-ink-soft">
          {total > 0 ? t(total === 1 ? 'wall.piecesOne' : 'wall.pieces', { n: total }) : t('mix.empty')}
        </span>
        {total > 0 && <span className="font-semibold">{t(addsToCart ? 'mix.adds' : 'mix.total', { price: totalText })}</span>}
      </div>
      {warning && (
        <p className="mt-2 text-sm text-rust" role="alert">
          {warning}
        </p>
      )}
    </div>
  );
}
