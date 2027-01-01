import { lineAmount } from '../../utils/quantityPrices';
import { wallPictures } from '../../utils/wallOrder';
import { Fragment, useEffect, useRef, useState } from 'react';
import { usePageMeta } from '../../utils/usePageMeta';
import { loadCheckoutDraft, saveCheckoutDraft, clearCheckoutDraft } from '../../utils/checkoutDraft';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { createOrder, getQuote } from '../../firebase/orders.service';
import { useCart, keyOf } from '../../context/CartContext';
import OptionSummary from '../../components/storefront/OptionSummary';
import WallCartCard from '../../components/storefront/WallCartCard';
import { groupCartRows } from '../../utils/wallGroups';
import { useLanguage } from '../../context/LanguageContext';
import { useStorefront } from '../../context/StorefrontContext';
import { formatPrice } from '../../utils/format';
import { checkPhone, checkEmail, checkField } from '../../utils/contactChecks';
import { filterTyped } from '../../utils/typingFilter';
import { makeTokenKeeper } from '../../utils/orderToken';
import { madeWording } from '../../utils/storefront';
import CheckoutHeader from '../../components/storefront/CheckoutHeader';
import {
  CHECKOUT_FIELDS,
  resolveFieldSettings,
  CUSTOM_FIELD_TYPES,
  MAX_CUSTOM_FIELDS,
} from '../../utils/checkoutFields';
import { shopPath } from '../../utils/shopPaths';
import { deliveryChoices } from '../../utils/governorates';
import { saveLastOrder } from '../../utils/lastOrder';
import { contactLinks } from '../../utils/contact';
import { useShopSlug } from '../../hooks/useShopSlug';

const inputClass =
  'mt-1 min-h-[44px] w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass';

// Turns a server error (code + data) into a message in the customer's language.
function useErrorText() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  return (err) => {
    const meta = { ...(err.meta || {}) };
    if (meta.customLabel) meta.field = meta.customLabel[language] || meta.customLabel.en;
    else if (meta.field) meta.field = t(`checkoutFields.${meta.field}`);
    if (meta.minOrder !== undefined) meta.min = formatPrice(meta.minOrder, language);
    const key =
      err.code === 'OUT_OF_STOCK' && err.meta?.stock > 0 ? 'OUT_OF_STOCK_PARTIAL' : err.code;
    return t(`errors.${key}`, { ...meta, defaultValue: t('errors.generic') });
  };
}

export default function Checkout() {
  const slug = useShopSlug();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { items, subtotal, clearCart } = useCart();
  const { tenant } = useStorefront();
  const errorText = useErrorText();

  // What the shop wants to ask for (set in Admin > Settings).
  const fieldSettings = resolveFieldSettings(tenant.checkout?.fields, tenant.checkout?.fieldsVersion);
  const visibleFields = CHECKOUT_FIELDS.filter((f) => fieldSettings[f.key].show);

  const zones = (tenant.shipping?.zones || []).filter((z) => z.active !== false);
  // Update 65: the customer picks a governorate, and the delivery area (with its price)
  // follows from it. Areas the shop has not mapped to governorates are offered by name,
  // exactly as before. Nobody can pick a price on its own any more.
  const choices = deliveryChoices(zones);
  const areaCount = choices.governorates.length + choices.otherZones.length;
  const hasAreas = areaCount > 0;

  // Extra questions the shop added itself (Admin > Settings).
  const customFields = (tenant.checkout?.customFields || [])
    .filter((f) => f.active !== false && CUSTOM_FIELD_TYPES.includes(f.type))
    .slice(0, MAX_CUSTOM_FIELDS);

  // Update 78: what was typed before a reload of this tab comes back (kept only in this tab, removed after the order)
  const fieldKeys = CHECKOUT_FIELDS.map((f) => f.key);
  const draftRef = useRef(undefined);
  if (draftRef.current === undefined) draftRef.current = loadCheckoutDraft(tenant.id, fieldKeys) || null;
  const draft = draftRef.current;
  const draftGov = draft ? choices.governorates.find((g) => g.key === draft.governorate) : null;
  const draftZone = draft && !draftGov ? choices.otherZones.find((z) => z.id === draft.zoneId) : null;

  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(CHECKOUT_FIELDS.map((f) => [f.key, ''])),
    ...(draft?.form || {}),
  }));
  const [custom, setCustom] = useState(() => draft?.custom || {});
  const [zoneId, setZoneId] = useState(() =>
    areaCount === 1
      ? choices.governorates[0]?.zoneId || choices.otherZones[0]?.id || ''
      : draftGov?.zoneId || draftZone?.id || ''
  );
  // the governorate the customer chose ('' when the shop's areas are not mapped to any)
  const [governorate, setGovernorate] = useState(() =>
    areaCount === 1 ? choices.governorates[0]?.key || '' : draftGov?.key || ''
  );
  useEffect(() => {
    saveCheckoutDraft(tenant.id, { form, custom, zoneId, governorate }, fieldKeys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, custom, zoneId, governorate, tenant.id]);
  const [promoInput, setPromoInput] = useState('');
  const [promoOpen, setPromoOpen] = useState(false); // the promo box stays folded behind a link until tapped
  const [appliedCode, setAppliedCode] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteArea, setQuoteArea] = useState(''); // the area (zone + governorate) the answer in `quote` was worked out for
  const [quoteBusy, setQuoteBusy] = useState(false); // waiting for the server's answer
  const [quoteFailed, setQuoteFailed] = useState(false); // the server could not be asked
  const [error, setError] = useState('');
  // Update 85: a message about missing boxes must not stay on screen after the customer changes them.
  useEffect(() => {
    setError('');
  }, [form, custom, zoneId, governorate]);
  const [submitting, setSubmitting] = useState(false);
  const tokenKeeper = useRef(null); // one-time order code: the same while the order content is the same (no double orders)
  if (!tokenKeeper.current) tokenKeeper.current = makeTokenKeeper();
  const [removedFrom, setRemovedFrom] = useState(''); // box where digits / symbols were just refused (name, country, city)
  const [website, setWebsite] = useState(''); // trap for bots (kept out of sight)
  const [touched, setTouched] = useState({}); // which boxes the customer already left

  // Friendly checks while typing (the server checks everything again).
  const countryCode = tenant.defaultCountryCode || '20';
  // Update 66: on a phone the round WhatsApp button is hidden on this page (it sat on the
  // Place order button), so the form offers a plain text link instead. It is the same link the
  // round button opens: same number, same country code, same hello message (src/utils/contact).
  // It follows the same switch as the round button (Admin > Settings > Contact), so a shop that
  // turned the button off gets no link either.
  const shopName = tenant.name?.[language] || tenant.name?.en || '';
  const whatsappLink = tenant.contact?.floatingWhatsapp
    ? contactLinks(tenant.contact, {
        countryCode,
        message: t('contact.whatsappHello', { shop: shopName }),
      }).whatsapp
    : '';
  const showWhatsappLink = Boolean(whatsappLink);
  // Tab title: "Checkout — <shop>" (before, the title of the product page stayed in the tab).
  usePageMeta(`${t('checkout.title')} — ${shopName}`, undefined);
  const phoneBad = form.phone.trim() !== '' && !checkPhone(form.phone, countryCode).ok;
  const emailCheck = checkEmail(form.email);
  const emailBad = form.email.trim() !== '' && !emailCheck.ok;
  // Name / city / street ... must look real (letters, no symbols, no "aaaa").
  const fieldBad = (key) => !checkField(key, form[key]).ok;

  // Ask the server for the real total whenever the cart, area or code changes.
  const requestId = useRef(0);
  useEffect(() => {
    if (items.length === 0) return undefined;
    const id = ++requestId.current;
    setQuoteBusy(true);
    const timer = setTimeout(async () => {
      try {
        const q = await getQuote({ tenantId: tenant.id, items, zoneId, governorate, promoCode: appliedCode });
        if (id === requestId.current) {
          setQuote(q);
          setQuoteArea(`${zoneId}|${governorate}`);
          setQuoteFailed(false);
        }
      } catch {
        if (id === requestId.current) {
          setQuote(null);
          setQuoteFailed(true);
        }
      } finally {
        if (id === requestId.current) setQuoteBusy(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [tenant.id, items, zoneId, governorate, appliedCode]);

  // A code is letters, numbers, - and _ only (the same rule as the server).
  const promoShapeBad = promoInput.trim() !== '' && !/^[A-Za-z0-9_-]+$/.test(promoInput.trim());

  function applyPromo() {
    setError('');
    if (promoShapeBad) return;
    setAppliedCode(promoInput.trim().toUpperCase());
  }

  // Typing in the box after a code was tried: forget the old try, so a wrong code can never block the order.
  function changePromo(value) {
    setPromoInput(value);
    setError('');
    if (appliedCode && value.trim().toUpperCase() !== appliedCode) setAppliedCode('');
  }

  function removePromo() {
    setAppliedCode('');
    setPromoInput('');
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (items.length === 0) {
      setError(t('errors.EMPTY_CART'));
      return;
    }
    // Quick checks here; the server checks everything again.
    const missing = visibleFields
      .filter((f) => fieldSettings[f.key].required && !form[f.key].trim())
      .map((f) => t(`checkoutFields.${f.key}`));
    if (hasAreas && !zoneId) missing.push(t(choices.governorates.length > 0 ? 'checkout.governorate' : 'checkout.deliveryArea'));
    if (missing.length > 0) {
      // every empty compulsory box at once (before, only the first one was named)
      setError(t('errors.BAD_FIELD', { field: missing.join(language === 'ar' ? '، ' : ', ') }));
      return;
    }
    for (const f of visibleFields) {
      if (fieldBad(f.key)) {
        setError(t('errors.BAD_FIELD_FORMAT', { field: t(`checkoutFields.${f.key}`) }));
        return;
      }
    }
    if (!checkPhone(form.phone, countryCode).ok) {
      setError(t('errors.BAD_PHONE'));
      return;
    }
    if (form.email.trim() && !checkEmail(form.email).ok) {
      setError(t('errors.BAD_EMAIL'));
      return;
    }
    for (const f of customFields) {
      const answer = custom[f.id];
      const empty = f.type === 'checkbox' ? answer !== true : !String(answer || '').trim();
      if (!empty && f.type === 'phone' && !checkPhone(answer, countryCode).ok) {
        setError(t('errors.BAD_PHONE'));
        return;
      }
      if (!empty && f.type === 'email' && !checkEmail(answer).ok) {
        setError(t('errors.BAD_EMAIL'));
        return;
      }
      if (f.required && empty) {
        setError(
          t('errors.BAD_FIELD', { field: f.label?.[language] || f.label?.en || '' })
        );
        return;
      }
    }
    if (hasAreas && !zoneId) {
      setError(t('errors.ZONE_REQUIRED'));
      return;
    }
    if (promoShapeBad) {
      setError(t('checkout.promoShapeBad'));
      return;
    }
    if (appliedCode && quote?.promoError) {
      setError(promoErrorText(quote.promoError));
      return;
    }
    if (appliedCode && (quoteBusy || quoteFailed || !quote?.promo)) {
      setError(t(quoteFailed ? 'checkout.promoCheckFailed' : 'checkout.promoChecking'));
      return;
    }

    setSubmitting(true);
    try {
      const pictures = wallPictures(items); // (the cart is emptied right after the order)
      const promoToSend = quote?.promo ? appliedCode : '';
      const result = await createOrder({
        tenantId: tenant.id,
        customer: form,
        custom,
        website,
        items,
        zoneId,
        governorate,
        promoCode: promoToSend,
        orderToken: tokenKeeper.current.get({ shop: tenant.id, form, custom, items, zoneId, governorate, promo: promoToSend }),
      });
      tokenKeeper.current.reset();
      clearCheckoutDraft(tenant.id);
      clearCart();
      // Update 64: remember it, so refreshing the thank-you page keeps the order number and receipt.
      saveLastOrder(tenant.id, {
        orderId: result.orderId,
        orderNumberLabel: result.orderNumberLabel,
        orderType: result.orderType,
        totalAmount: result.totalAmount,
        receipt: result.receipt || null,
        walls: pictures,
      });
      navigate(shopPath(slug, `/thank-you`), {
        state: {
          orderId: result.orderId,
          orderNumberLabel: result.orderNumberLabel,
          orderType: result.orderType,
          totalAmount: result.totalAmount,
          receipt: result.receipt || null, // what was really saved (from the server): the receipt on the thank-you page
          walls: pictures, // small pictures of the planned walls for the thank-you page
        },
      });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  }

  function promoErrorText(promoError) {
    return errorText({ code: promoError.code, meta: promoError.meta });
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen">
        <CheckoutHeader slug={slug} />
        <div className="flex flex-col items-center px-4 pt-24 text-center">
          <p className="text-ink-soft">{t('storefront.emptyCart')}</p>
          <Link to={shopPath(slug, ``)} className="mt-4 inline-flex min-h-[44px] items-center text-brass-dark hover:underline">
            {t('storefront.backToShop')}
          </Link>
        </div>
      </div>
    );
  }

  const money = (n) => formatPrice(n, language);
  const chosenZone = zones.find((z) => z.id === zoneId);
  const shown = quote || { subtotal, discount: 0, shippingFee: 0, total: subtotal };
  // Update 45: with an area chosen but no answer from the server yet (or it could not be asked), the delivery fee
  // is NOT known: never show it as "Free" and dim the totals. The order itself is always priced by the server.
  // Update 67: an answer worked out for ANOTHER area (the customer just changed the governorate) is not the fee
  // of this area either, so the shipping row shows a dash until the new answer arrives (never an old fee under a new name).
  const quoteIsForThisArea = Boolean(quote) && quoteArea === `${zoneId}|${governorate}`;
  const feeUnknown = Boolean(chosenZone) && !quoteIsForThisArea;
  const waitingForFee = feeUnknown && !quoteFailed;
  // The place the fee is for, in the language of the page: the governorate, or the area's name.
  const chosenPlace = governorate
    ? t(`governorates.${governorate}`, { defaultValue: governorate })
    : chosenZone
      ? chosenZone.name?.[language] || chosenZone.name?.en || ''
      : '';
  const shippingLabel = chosenPlace ? t('checkout.shippingTo', { place: chosenPlace }) : t('checkout.shipping');
  const shippingValue = feeUnknown ? '—' : shown.shippingFee === 0 ? t('checkout.free') : money(shown.shippingFee);

  // Update 70: the governorate sits right above the street / area boxes, so the delivery fee and the total appear early.
  const deliveryAnchor = ['area', 'street'].find((k) => visibleFields.some((f) => f.key === k)) || null;
  const deliveryBlock = hasAreas && (
          <div>
            <label className="block text-sm text-ink-soft" htmlFor="zone">
              {t(choices.governorates.length > 0 ? 'checkout.governorate' : 'checkout.deliveryArea')}{' '}
              <span className="text-rust">*</span>
            </label>
            <select
              id="zone"
              value={governorate ? `g:${governorate}` : zoneId ? `z:${zoneId}` : ''}
              onChange={(e) => {
                const [kind, value] = String(e.target.value).split(':');
                if (kind === 'g') {
                  const found = choices.governorates.find((g) => g.key === value);
                  setGovernorate(found ? found.key : '');
                  setZoneId(found ? found.zoneId : '');
                } else {
                  setGovernorate('');
                  setZoneId(value || '');
                }
              }}
              className={inputClass}
              data-delivery-select
            >
              <option value="">
                {t(choices.governorates.length > 0 ? 'checkout.chooseGovernorate' : 'checkout.chooseArea')}
              </option>
              {choices.governorates.map((g) => (
                <option key={g.key} value={`g:${g.key}`}>
                  {t(`governorates.${g.key}`, { defaultValue: g.name[language] || g.name.en })}
                </option>
              ))}
              {choices.otherZones.length > 0 &&
                (choices.governorates.length > 0 ? (
                  <optgroup label={t('checkout.otherAreas')}>
                    {choices.otherZones.map((z) => (
                      <option key={z.id} value={`z:${z.id}`}>
                        {z.name?.[language] || z.name?.en}
                      </option>
                    ))}
                  </optgroup>
                ) : (
                  choices.otherZones.map((z) => (
                    <option key={z.id} value={`z:${z.id}`}>
                      {z.name?.[language] || z.name?.en}
                    </option>
                  ))
                ))}
            </select>
            {chosenZone && Number(chosenZone.freeAbove) > 0 && (
              <p className="mt-1 text-xs text-ink-faint">
                {t('checkout.freeAbove', { amount: money(chosenZone.freeAbove) })}
              </p>
            )}
          </div>
        );

  return (
    <div className="min-h-screen pb-28 md:pb-12">
    <CheckoutHeader slug={slug} />
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8">
    <div className="max-w-lg">
      <h1 className="font-display text-2xl font-semibold">{t('checkout.title')}</h1>

      {/* ----- items ----- */}
      <div className="mt-6 rounded-md border border-ink/10 bg-paper-soft p-4">
        {groupCartRows(items).map((row) => {
          if (row.wallId) {
            return (
              <div key={row.wallId} className="border-b border-ink/10 py-3 first:pt-0">
                <WallCartCard lines={row.lines} />
              </div>
            );
          }
          const { item } = row;
          return (
          <div key={keyOf(item)} className="flex justify-between gap-3 border-b border-ink/10 py-3 text-sm first:pt-0">
            <span>
              {item.name?.[language] || item.name?.en} × {item.quantity}
              {item.isPreorder && (
                <span className="ms-2 rounded border border-ink/25 px-1.5 py-0.5 text-[11px] text-ink-soft">
                  {t(item.madeStyle === 'madeToOrder' ? 'storefront.madeToOrder' : 'storefront.preorder')}
                </span>
              )}
              <OptionSummary labels={item.optionLabels} />
              {item.tierMinQty > 0 && (
                <span className="mt-0.5 block text-xs text-sage-dark">{t('storefront.qtyPriceApplied')}</span>
              )}
              {item.packageSize > 0 && (
                <span className="mt-0.5 block text-xs text-sage-dark">{t('storefront.pkgApplied')}</span>
              )}
            </span>
            <span>{money(lineAmount(item))}</span>
          </div>
          );
        })}
        {hasAreas && chosenZone && (
          <div className="mt-2 flex justify-between border-t border-ink/10 pt-2 text-sm" data-checkout-top-shipping aria-live="polite">
            <span className="text-ink-soft">{shippingLabel}</span>
            <span className={waitingForFee ? 'opacity-60' : undefined}>{shippingValue}</span>
          </div>
        )}
        <div
          className={
            'flex justify-between text-sm font-semibold ' +
            (hasAreas && chosenZone ? 'pt-1' : 'mt-2 border-t border-ink/10 pt-2')
          }
          data-checkout-top-total
          aria-live="polite"
        >
          <span>{t('checkout.total')}</span>
          <span className={waitingForFee ? 'opacity-60' : undefined}>{money(shown.total)}</span>
        </div>
        {hasAreas && !chosenZone && (
          <p className="mt-1 text-xs text-ink-soft" data-fee-hint>
            {t(choices.governorates.length > 0 ? 'checkout.chooseGovernorateForFee' : 'checkout.chooseAreaForFee')}
          </p>
        )}
      </div>

      {items.some((i) => i.isPreorder) && (
        <p className="mt-4 rounded border border-brass/30 bg-brass/10 px-3 py-2 text-sm text-brass-dark">
          {t(madeWording(items.filter((i) => i.isPreorder)) === 'madeToOrder' ? 'storefront.madeToOrderCartNotice' : 'storefront.preorderCartNotice')}
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {/* ----- customer details (the shop chooses which fields) ----- */}
        {visibleFields.map((f) => {
          const required = fieldSettings[f.key].required;
          const label = (
            <>
              {t(`checkoutFields.${f.key}`)}
              {required ? (
                <span className="text-rust"> *</span>
              ) : (
                <span className="text-ink-faint"> ({t('checkout.optional')})</span>
              )}
            </>
          );
          return (
            <Fragment key={f.key}>
            {f.key === deliveryAnchor && deliveryBlock}
            <div>
            <label className="block text-sm text-ink-soft">
              {label}
              {f.type === 'textarea' ? (
                <textarea
                  rows={2}
                  value={form[f.key]}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                  className={inputClass}
                />
              ) : (
                <input
                  type={f.type}
                  autoComplete={f.autoComplete}
                  dir={f.type === 'email' || f.type === 'tel' ? 'ltr' : undefined}
                  value={form[f.key]}
                  onChange={(e) => {
                    const typed = filterTyped(f.key, e.target.value);
                    setRemovedFrom(typed.changed ? f.key : '');
                    setForm({ ...form, [f.key]: typed.value });
                  }}
                  onBlur={() => {
                    setRemovedFrom('');
                    setTouched({ ...touched, [f.key]: true });
                  }}
                  className={`${inputClass} ${f.type === 'email' || f.type === 'tel' ? 'rtl:text-right' : ''}`}
                />
              )}
            </label>
            {removedFrom === f.key && (
              <p className="mt-1 text-xs text-ink-soft" role="status">{t('checkout.lettersOnly')}</p>
            )}
            {!['phone', 'email'].includes(f.key) && touched[f.key] && fieldBad(f.key) && (
              <p className="mt-1 text-xs text-rust">
                {t('errors.BAD_FIELD_FORMAT', { field: t(`checkoutFields.${f.key}`) })}
              </p>
            )}
            {f.key === 'phone' && touched.phone && phoneBad && (
              <p className="mt-1 text-xs text-rust">{t('errors.BAD_PHONE')}</p>
            )}
            {f.key === 'email' && touched.email && emailBad && (
              <p className="mt-1 text-xs text-rust">{t('errors.BAD_EMAIL')}</p>
            )}
            {f.key === 'email' && touched.email && emailCheck.suggestion && (
              <p className="mt-1 text-xs text-brass-dark">
                {t('checkout.emailDidYouMean', { email: emailCheck.suggestion })}{' '}
                <button
                  type="button"
                  onClick={() => setForm({ ...form, email: emailCheck.suggestion })}
                  className="font-semibold underline"
                >
                  {t('checkout.emailUseThis')}
                </button>
              </p>
            )}
            </div>
            </Fragment>
          );
        })}
        {!deliveryAnchor && deliveryBlock}

        {/* ----- the shop's own extra questions ----- */}
        {customFields.map((f) => {
          const label = f.label?.[language] || f.label?.en || '';
          const mark = f.required ? (
            <span className="text-rust"> *</span>
          ) : (
            <span className="text-ink-faint"> ({t('checkout.optional')})</span>
          );
          const value = custom[f.id] ?? (f.type === 'checkbox' ? false : '');
          const set = (v) => setCustom({ ...custom, [f.id]: v });

          if (f.type === 'checkbox') {
            return (
              <label key={f.id} className="flex items-start gap-2 text-sm text-ink-soft">
                <input
                  type="checkbox"
                  checked={value === true}
                  onChange={(e) => set(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {label}
                  {mark}
                </span>
              </label>
            );
          }
          return (
            <label key={f.id} className="block text-sm text-ink-soft">
              {label}
              {mark}
              {f.type === 'textarea' ? (
                <textarea
                  rows={2}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className={inputClass}
                />
              ) : f.type === 'select' ? (
                <select value={value} onChange={(e) => set(e.target.value)} className={inputClass}>
                  <option value="">{t('checkout.choose')}</option>
                  {(f.options || []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o[language] || o.en}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={
                    { text: 'text', number: 'number', email: 'email', phone: 'tel', date: 'date' }[
                      f.type
                    ]
                  }
                  step={f.type === 'number' ? 'any' : undefined}
                  dir={['email', 'phone', 'number'].includes(f.type) ? 'ltr' : undefined}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className={`${inputClass} ${['email', 'phone', 'number'].includes(f.type) ? 'rtl:text-right' : ''}`}
                />
              )}
            </label>
          );
        })}

        {/* ----- promo code (folded behind a link until the customer wants it) ----- */}
        {!promoOpen && !appliedCode && !promoInput && !quote?.promo ? (
          <div>
            <button
              type="button"
              // keep the field the customer was typing in focused (a blur can show a message above this link and move it,
              // which made the first tap on a phone get lost)
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setPromoOpen(true)}
              className="inline-flex min-h-[44px] items-center text-sm text-ink-soft underline"
              data-promo-link
            >
              {t('checkout.promoLink')}
            </button>
          </div>
        ) : (
        <div>
          <label className="block text-sm text-ink-soft" htmlFor="promo">
            {t('checkout.promoLabel')}
          </label>
          {quote?.promo ? (
            <div className="mt-1 flex items-center justify-between rounded border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage-dark">
              <span>{t('checkout.promoApplied', { code: quote.promo.code })}</span>
              <button type="button" onClick={removePromo} className="underline">
                {t('checkout.promoRemove')}
              </button>
            </div>
          ) : (
            <div className="mt-1 flex gap-2">
              <input
                id="promo"
                type="text"
                dir="ltr"
                value={promoInput}
                onChange={(e) => changePromo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyPromo();
                  }
                }}
                className="min-h-[44px] w-full rounded border border-ink/15 bg-white px-3 py-2 uppercase text-ink outline-none focus-visible:border-brass"
              />
              <button
                type="button"
                onClick={applyPromo}
                disabled={!promoInput.trim()}
                className="rounded border border-ink/15 px-4 text-sm hover:border-brass disabled:opacity-50"
              >
                {t('checkout.promoApply')}
              </button>
            </div>
          )}
          {promoShapeBad && <p className="mt-1 text-sm text-rust">{t('checkout.promoShapeBad')}</p>}
          {appliedCode && !quote?.promo && quoteBusy && (
            <p className="mt-1 text-sm text-ink-soft">{t('checkout.promoChecking')}</p>
          )}
          {appliedCode && !quoteBusy && quoteFailed && (
            <p className="mt-1 text-sm text-rust">{t('checkout.promoCheckFailed')}</p>
          )}
          {appliedCode && !quoteBusy && !quoteFailed && !quote?.promo && quote?.promoError && (
            <p className="mt-1 text-sm text-rust">
              {promoErrorText(quote.promoError)}{' '}
              <button type="button" onClick={removePromo} className="underline">
                {t('checkout.promoRemove')}
              </button>
            </p>
          )}
        </div>

        )}

        {/* ----- totals (calculated by the server) ----- */}
        <div className="space-y-1 rounded-md border border-ink/10 bg-paper-soft p-4 text-sm" aria-live="polite">
          <div className="flex justify-between">
            <span className="text-ink-soft">{t('storefront.subtotal')}</span>
            <span>{money(shown.subtotal)}</span>
          </div>
          {shown.discount > 0 && (
            <div className="flex justify-between text-sage-dark">
              <span>{t('checkout.discount')}</span>
              <span>− {money(shown.discount)}</span>
            </div>
          )}
          {hasAreas && (
            <div className="flex justify-between">
              <span className="text-ink-soft">{shippingLabel}</span>
              <span>{!chosenZone ? '—' : shippingValue}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-ink/10 pt-2 text-base font-semibold">
            <span>{t('checkout.total')}</span>
            <span className={waitingForFee ? 'opacity-60' : undefined}>{money(shown.total)}</span>
          </div>
          {feeUnknown && quoteFailed && (
            <p className="pt-1 text-xs text-ink-faint" role="status" data-fee-unknown>
              {t('checkout.feeUnknown')}
            </p>
          )}
        </div>

        <div className="rounded border border-ink/15 bg-white px-3 py-2 text-sm text-ink-soft">
          {t('checkout.paymentMethod')}: <strong>{t('checkout.cod')}</strong>
        </div>

        {/* Hidden trap: people never see or fill this; bots do. */}
        <div aria-hidden="true" className="absolute -start-[9999px] h-0 w-0 overflow-hidden opacity-0">
          <label aria-hidden="true">
            Website
            <input
              type="text"
              name="website"
              aria-hidden="true"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </label>
        </div>

        {error && <p className="text-sm text-rust">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-ink py-3 text-sm font-semibold uppercase tracking-wider text-paper transition hover:bg-brass hover:text-on-brass disabled:opacity-60"
        >
          {submitting ? t('checkout.placingOrder') : t('checkout.placeOrder')}
        </button>

        {/* Update 66: a way to ask a question on a phone, where the round WhatsApp button is
            hidden on this page. It sits in the page flow, so it never covers the Place order
            button or a sticky bar, and it is not shown on bigger screens (the round button is). */}
        {showWhatsappLink && (
          <p className="text-center text-sm md:hidden">
            <a
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="text-ink-soft underline"
              data-checkout-whatsapp
            >
              {t('contact.whatsappLabel')}
            </a>
          </p>
        )}
      </form>
    </div>
    </div>
    </div>
  );
}
