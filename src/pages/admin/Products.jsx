import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTenant } from '../../context/TenantContext';
import { useLanguage } from '../../context/LanguageContext';
import AdminTopBar from '../../components/admin/AdminTopBar';
import LoadError from '../../components/admin/LoadError';
import ImageField from '../../components/admin/ImageField';
import VideoField from '../../components/admin/VideoField';
import { MAX_VIDEO_MB, optimizedImage, imageSrcSet, ADMIN_CARD_WIDTHS, ADMIN_CARD_SIZES } from '../../utils/images';
import { useAudit } from '../../hooks/useAudit';
import { downloadFile } from '../../utils/csv';
import { productsToCsv } from '../../utils/exports';
import { diffFields } from '../../utils/audit';
import OptionsEditor from '../../components/admin/OptionsEditor';
import StockPanel from '../../components/admin/StockPanel';
import { useActor } from '../../hooks/useActor';
import { Link } from 'react-router-dom';
import PreviewPane from '../../components/admin/PreviewPane';
import { usePreviewLayout } from '../../hooks/usePreviewLayout';
import { productFields } from '../../utils/productForm';
import { optionsToForm, optionsAreValid } from '../../utils/productOptionsForm';
import { formatPrice } from '../../utils/format';
import { LOW_STOCK_THRESHOLD } from '../../utils/constants';
import { tracksStock } from '../../utils/storefront';
import { COUNTABLE_TYPES, MAX_COUNTED, countedRows, isOptionCounted } from '../../utils/optionStock';
import { MAX_TIERS, SAFETY_MAX_QTY, cleanPackage, cleanTiers, packageProblem, tiersProblem, savingPercent } from '../../utils/quantityPrices';
import {
  listProducts,
  listProductCostDetails,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../../firebase/products.service';


const emptyForm = {
  options: [],
  images: [],
  relatedIds: [],
  nameEn: '',
  nameAr: '',
  descriptionEn: '',
  descriptionAr: '',
  price: '',
  priceTiers: [], // quantity prices: rows of { minQty, price } (typed as text)
  packageQty: '', // package price: pieces in a package (typed as text), '' = none
  packagePrice: '', // package price: what a full package costs (typed as text)
  wallDesigner: false, // the customer plans a wall of pieces on the product page (number of pieces = quantity)
  colourQuantities: false, // the customer chooses a quantity for each colour (update 69)
  tierGroupOption: '', // '' = price steps count all pieces together; else the id of a colour / choice option counted separately
  minQty: '', // optional: fewest pieces per order
  maxQty: '', // optional: most pieces per order
  costPrice: '',
  stock: '',
  sku: '',
  shippingExtra: '',
  imageUrl: '',
  videoUrl: '',
  categoryEn: '',
  categoryAr: '',
  featured: false,
  homeOrder: '',
  listOrder: '',
  isActive: true,
  isPreorder: false,
  backorder: false, // stock first, then made to order
  countedOptions: [], // ids of the options that count their own stock
  preorderStyle: 'preorder',
  comingSoon: false,
  preorderMessageEn: '',
  preorderMessageAr: '',
};

// Colour / choice lists of the form that can count their own stock (they need at least one named value).
const countableInForm = (form) =>
  (form.options || []).filter(
    (o) =>
      COUNTABLE_TYPES.includes(o.type) &&
      (o.values || []).some((v) => (v.labelEn || '').trim() || (v.labelAr || '').trim())
  );

// The numbers of a product that counts stock per option, grouped by option: "Colour: Gold 3 · Black 0".
function CountedNumbers({ product, language }) {
  const rows = countedRows(product);
  const groups = [];
  rows.forEach((r) => {
    let g = groups.find((x) => x.id === r.optionId);
    if (!g) {
      g = { id: r.optionId, label: r.optionLabel?.[language] || r.optionLabel?.en || r.optionId, rows: [] };
      groups.push(g);
    }
    g.rows.push(r);
  });
  return (
    <div className="mt-1 space-y-0.5 text-xs text-ink-soft">
      {groups.map((g) => (
        <p key={g.id}>
          <span className="text-ink-faint">{g.label}: </span>
          {g.rows.map((r, i) => (
            <span key={r.key} className={r.left <= 0 ? 'text-rust' : ''}>
              {i > 0 && ' · '}
              {r.valueLabel?.[language] || r.valueLabel?.en} <strong dir="ltr">{r.left}</strong>
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

export default function Products() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { tenant } = useTenant();
  const log = useAudit(); // records who changed what (Activity log)
  const actor = useActor();
  const [stockPanel, setStockPanel] = useState(null); // { id, mode: 'restock' | 'adjust' }
  const [stockMessage, setStockMessage] = useState('');

  const [products, setProducts] = useState([]);
  const [costs, setCosts] = useState({}); // private cost prices by product id
  const [optionCostsMap, setOptionCostsMap] = useState({}); // private extra cost of each choice
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const wide = usePreviewLayout(); // computer: preview beside the form; phone: opens full-screen
  const [previewOpen, setPreviewOpen] = useState(false);

  async function refresh() {
    if (!tenant) return;
    setLoading(true);
    setLoadFailed(false);
    try {
      const [data, costMap] = await Promise.all([
        listProducts(tenant.id),
        listProductCostDetails(tenant.id),
      ]);
      setCosts(Object.fromEntries(Object.entries(costMap).map(([id, c]) => [id, c.costPrice])));
      setOptionCostsMap(Object.fromEntries(Object.entries(costMap).map(([id, c]) => [id, c.optionCosts])));
      setProducts(
        data.sort(
          (a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
        )
      );
    } catch {
      setLoadFailed(true);
    }
    setLoading(false);
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  function startAdd() {
    setForm(emptyForm);
    setEditingId('new');
    setError('');
  }

  function startEdit(p) {
    setForm({
      nameEn: p.name?.en || '',
      nameAr: p.name?.ar || '',
      descriptionEn: p.description?.en || '',
      descriptionAr: p.description?.ar || '',
      price: p.price,
      priceTiers: (p.priceTiers || []).map((x) => ({ minQty: String(x.minQty), price: String(x.price) })),
      packageQty: p.packageQty > 0 ? String(p.packageQty) : '',
      packagePrice: p.packageQty > 0 && p.packagePrice > 0 ? String(p.packagePrice) : '',
      wallDesigner: p.wallDesigner === true,
      colourQuantities: p.colourQuantities === true && p.wallDesigner !== true,
      tierGroupOption: p.tierGroupOption || '',
      minQty: p.minQty > 0 ? String(p.minQty) : '',
      maxQty: p.maxQty > 0 ? String(p.maxQty) : '',
      costPrice: costs[p.id] ?? '',
      options: optionsToForm(p.options, optionCostsMap[p.id]),
      images: p.images || [],
      relatedIds: p.relatedIds || [],
      stock: p.stock,
      sku: p.sku || '',
      shippingExtra: p.shippingExtra ?? '',
      imageUrl: p.imageUrl || '',
      videoUrl: p.videoUrl || '',
      categoryEn: p.category?.en || '',
      categoryAr: p.category?.ar || '',
      featured: p.featured === true,
      homeOrder: p.homeOrder > 0 ? String(p.homeOrder) : '',
      listOrder: p.listOrder > 0 ? String(p.listOrder) : '',
      isActive: p.isActive,
      isPreorder: p.isPreorder === true,
      backorder: p.backorder === true,
      countedOptions: p.countedOptions || [],
      preorderStyle: p.preorderStyle === 'madeToOrder' ? 'madeToOrder' : 'preorder',
      comingSoon: p.comingSoon === true,
      preorderMessageEn: p.preorderMessage?.en || '',
      preorderMessageAr: p.preorderMessage?.ar || '',
    });
    setEditingId(p.id);
    setError('');
  }

  function cancelForm() {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.nameEn.trim()) {
      setError(t('products.nameRequired'));
      return;
    }
    if (form.price === '' || Number(form.price) < 0) {
      setError(t('products.badPrice'));
      return;
    }
    if (form.costPrice !== '' && Number(form.costPrice) < 0) {
      setError(t('products.badCost'));
      return;
    }
    const tierProblem = tiersProblem(form.priceTiers, form.price);
    if (tierProblem) {
      setError(t(`products.tierErr_${tierProblem}`));
      return;
    }
    // Package price ("every 3 pieces cost 500"): complete, whole pieces, cheaper than buying one by one, and not together with price steps.
    const pkgProblem = packageProblem(form.packageQty, form.packagePrice, form.price);
    if (pkgProblem) {
      setError(t(`products.packageErr_${pkgProblem}`));
      return;
    }
    if (form.packageQty !== '' && form.priceTiers.some((r) => String(r.minQty).trim() !== '' || String(r.price).trim() !== '')) {
      setError(t('products.packageErr_both'));
      return;
    }
    const minNum = form.minQty === '' ? 0 : Number(form.minQty);
    const maxNum = form.maxQty === '' ? 0 : Number(form.maxQty);
    if (
      (form.minQty !== '' && (!Number.isInteger(minNum) || minNum < 2)) ||
      (form.maxQty !== '' && (!Number.isInteger(maxNum) || maxNum < 1)) ||
      (minNum > 0 && maxNum > 0 && maxNum < minNum)
    ) {
      setError(t('products.limitsErr'));
      return;
    }
    if (!optionsAreValid(form.options)) {
      setError(t('options.errInvalid'));
      return;
    }
    const countingNow = !form.isPreorder && countableInForm(form).some((o) => form.countedOptions.includes(o.id));
    if (
      editingId === 'new' &&
      !form.isPreorder &&
      !form.comingSoon &&
      !countingNow &&
      (form.stock === '' || Number(form.stock) < 0)
    ) {
      setError(t('products.badStock'));
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (editingId === 'new') {
        const newId = await createProduct(tenant.id, form, actor);
        log({
          action: 'product.create',
          entityType: 'product',
          entityId: newId,
          entityLabel: form.nameEn,
          changes: [
            { field: 'price', to: String(form.price) },
            { field: 'stock', to: String(form.stock === '' ? 0 : form.stock) },
          ],
        });
      } else {
        const original = products.find((p) => p.id === editingId);
        await updateProduct(tenant.id, editingId, form, actor);
        const changes = diffFields(
          {
            name: original?.name?.en,
            price: original?.price,
            qtyPrices: (original?.priceTiers || []).map((x) => `${x.minQty}:${x.price}`).join(','),
            package: original?.packageQty > 0 ? `${original.packageQty}:${original.packagePrice}` : '',
            minQty: original?.minQty || 0,
            maxQty: original?.maxQty || 0,
            cost: costs[editingId] ?? '',
            active: original?.isActive,
            preorder: original?.isPreorder === true,
            backorder: original?.backorder === true,
            countedBy: (original?.countedOptions || []).join(','),
            comingSoon: original?.comingSoon === true,
            wallDesigner: original?.wallDesigner === true,
            colourQuantities: original?.colourQuantities === true,
            sku: original?.sku || '',
            shippingExtra: original?.shippingExtra || 0,
            options: (original?.options || []).length,
          },
          {
            name: form.nameEn,
            price: Number(form.price),
            qtyPrices: cleanTiers(form.priceTiers, form.price).map((x) => `${x.minQty}:${x.price}`).join(','),
            package: cleanPackage({ packageQty: form.packageQty, packagePrice: form.packagePrice, price: form.price })
              ? `${Number(form.packageQty)}:${Number(form.packagePrice)}`
              : '',
            minQty: minNum,
            maxQty: maxNum,
            cost: form.costPrice === '' ? '' : Number(form.costPrice),
            active: form.isActive,
            preorder: form.isPreorder,
            backorder: form.backorder,
            countedBy: countableInForm(form)
              .filter((o) => form.countedOptions.includes(o.id))
              .map((o) => o.id)
              .join(','),
            comingSoon: form.comingSoon,
            wallDesigner: form.wallDesigner === true,
            colourQuantities: form.colourQuantities === true && form.wallDesigner !== true,
            sku: form.sku || '',
            shippingExtra: Number(form.shippingExtra) || 0,
            options: form.options.length,
          }
        );
        if (changes.length > 0) {
          log({
            action: 'product.update',
            entityType: 'product',
            entityId: editingId,
            entityLabel: form.nameEn,
            changes,
          });
        }
      }
      cancelForm();
      await refresh();
    } catch (err) {
      setError(t('products.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    if (
      !window.confirm(t('products.confirmDelete'))
    ) {
      return;
    }
    const removed = products.find((p) => p.id === id);
    await deleteProduct(id);
    log({
      action: 'product.delete',
      entityType: 'product',
      entityId: id,
      entityLabel: removed?.name?.en || '',
    });
    await refresh();
  }

  // The product as it would be saved right now (the live preview shows exactly this).
  let draftProduct = null;
  if (editingId !== null) {
    try {
      draftProduct = productFields(form);
    } catch {
      draftProduct = null; // a half-typed form never breaks the page
    }
  }

  return (
    <div className="min-h-screen px-6 py-10">
      <AdminTopBar />
      {stockMessage && (
        <p className="mb-4 rounded border border-sage/40 bg-sage/10 px-3 py-2 text-sm text-sage-dark">
          {stockMessage}
        </p>
      )}
      <div className="mb-8 flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold">
          {t('admin.products')}
        </h1>
        {editingId === null && (
          <div className="flex gap-3">
            {products.length > 0 && (
              <button
                onClick={() =>
                  downloadFile(
                    `products-${new Date().toISOString().slice(0, 10)}.csv`,
                    productsToCsv(products, costs, { language, t, includeCost: true })
                  )
                }
                className="rounded border border-ink/15 px-3 py-2 text-sm text-ink-soft hover:border-brass hover:text-brass"
              >
                {t('exports.button')}
              </button>
            )}
            <button
              onClick={startAdd}
              className="rounded bg-ink px-4 py-2 text-sm text-paper transition hover:bg-brass"
            >
              {t('products.add')}
            </button>
          </div>
        )}
      </div>

      {editingId !== null && (
        <div className="mb-8 flex items-start gap-8">
        <form
          onSubmit={handleSave}
          className="grid min-w-0 max-w-2xl flex-1 gap-4 rounded-md border border-ink/10 bg-paper-soft p-6 sm:grid-cols-2"
        >
          <h2 className="col-span-full font-display text-lg font-medium">
            {editingId === 'new' ? t('products.addTitle') : t('products.editTitle')}
          </h2>

          <label className="text-sm text-ink-soft">
            {t('products.nameEn')}
            <input
              type="text"
              value={form.nameEn}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
          </label>

          <label className="text-sm text-ink-soft">
            {t('products.nameAr')}
            <input
              type="text"
              dir="rtl"
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
          </label>

          <label className="col-span-full text-sm text-ink-soft">
            {t('products.descEn')}
            <textarea
              rows={2}
              value={form.descriptionEn}
              onChange={(e) =>
                setForm({ ...form, descriptionEn: e.target.value })
              }
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
          </label>

          <label className="col-span-full text-sm text-ink-soft">
            {t('products.descAr')}
            <textarea
              rows={2}
              dir="rtl"
              value={form.descriptionAr}
              onChange={(e) =>
                setForm({ ...form, descriptionAr: e.target.value })
              }
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
          </label>

          <label className="text-sm text-ink-soft">
            {t('products.price')}
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
          </label>

          <label className="text-sm text-ink-soft">
            {t('products.cost')}
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.costPrice}
              onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
            <span className="mt-1 block text-xs text-ink-faint">
              {t('products.costHint')}
              {form.price !== '' && form.costPrice !== '' && (
                <>
                  {' '}
                  {t('products.profitPerUnit')}{' '}
                  <strong>
                    {formatPrice(Number(form.price) - Number(form.costPrice), language)}
                  </strong>
                </>
              )}
            </span>
          </label>

          {/* ----- quantity prices + limits per order ----- */}
          <div className="rounded-md border border-ink/10 bg-paper-soft p-4 text-sm text-ink-soft">
            <p className="font-medium text-ink">{t('products.qtyPricesTitle')}</p>
            <p className="mt-1 text-xs text-ink-faint">{t('products.qtyPricesHelp')}</p>
            <div className="mt-3 space-y-2">
              {form.priceTiers.map((row, i) => {
                const saving =
                  Number(row.price) >= 0 && row.price !== '' ? savingPercent(form.price, Number(row.price)) : 0;
                return (
                  <div key={i} className="flex flex-wrap items-end gap-2">
                    <label className="text-xs">
                      {t('products.tierFrom')}
                      <input
                        type="number"
                        min="2"
                        step="1"
                        value={row.minQty}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            priceTiers: form.priceTiers.map((r, idx) => (idx === i ? { ...r, minQty: e.target.value } : r)),
                          })
                        }
                        className="mt-1 block w-24 rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                      />
                    </label>
                    <label className="text-xs">
                      {t('products.tierPrice')}
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.price}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            priceTiers: form.priceTiers.map((r, idx) => (idx === i ? { ...r, price: e.target.value } : r)),
                          })
                        }
                        className="mt-1 block w-28 rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                      />
                    </label>
                    <span className="pb-2 text-xs text-ink-faint">
                      {saving > 0 && t('products.tierSaving', { n: saving })}
                      {form.costPrice !== '' && row.price !== '' && (
                        <>
                          {saving > 0 ? ' · ' : ''}
                          {t('products.tierProfit', {
                            amount: formatPrice(Number(row.price) - Number(form.costPrice), language),
                          })}
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, priceTiers: form.priceTiers.filter((_, idx) => idx !== i) })}
                      className="pb-2 text-xs text-rust hover:underline"
                    >
                      {t('products.tierRemove')}
                    </button>
                  </div>
                );
              })}
            </div>
            {form.priceTiers.length < MAX_TIERS && (
              <button
                type="button"
                onClick={() => setForm({ ...form, priceTiers: [...form.priceTiers, { minQty: '', price: '' }] })}
                className="mt-3 text-sm text-brass hover:underline"
              >
                {t('products.tierAdd')}
              </button>
            )}

            {/* Package price: a fixed price for a full package ("3 pieces for 500"); used instead of price steps */}
            <div className="mt-5 border-t border-ink/10 pt-4" data-package-form>
              <p className="font-medium text-ink">{t('products.packageTitle')}</p>
              <p className="mt-1 text-xs text-ink-faint">{t('products.packageHelp')}</p>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <label className="text-xs">
                  {t('products.packageQty')}
                  <input
                    type="number"
                    min="2"
                    inputMode="numeric"
                    value={form.packageQty}
                    onChange={(e) => setForm({ ...form, packageQty: e.target.value })}
                    className="mt-1 block w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                  />
                </label>
                <label className="text-xs">
                  {t('products.packagePrice')}
                  <input
                    type="number"
                    min="0"
                    inputMode="decimal"
                    value={form.packagePrice}
                    onChange={(e) => setForm({ ...form, packagePrice: e.target.value })}
                    className="mt-1 block w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                  />
                </label>
              </div>
              {(() => {
                const pkg = cleanPackage({ packageQty: form.packageQty, packagePrice: form.packagePrice, price: form.price });
                if (!pkg) return null;
                const each = pkg.price / pkg.qty;
                const cost = form.costPrice === '' ? null : Number(form.costPrice);
                return (
                  <p className="mt-2 text-xs text-ink-faint" data-package-summary>
                    {t('products.packageSummary', {
                      saving: Math.round((pkg.qty * Number(form.price) - pkg.price) * 100) / 100,
                      each: Math.round(each * 100) / 100,
                    })}
                    {cost !== null && Number.isFinite(cost) && ` ${t('products.packageProfit', { profit: Math.round((each - cost) * 100) / 100 })}`}
                  </p>
                );
              })()}
            </div>

            {/* How the pieces are counted for the price steps / the package: all together, or separately for each colour / choice */}
            {(form.priceTiers.length > 0 || form.packageQty !== '') && (
              <label className="mt-4 block text-xs">
                {t('products.tierGroup')}
                <select
                  value={form.tierGroupOption}
                  onChange={(e) => setForm({ ...form, tierGroupOption: e.target.value })}
                  className="mt-1 block w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                >
                  <option value="">{t('products.tierGroupTogether')}</option>
                  {(form.options || [])
                    .filter((o) => (o.type === 'color' || o.type === 'choice') && (o.labelEn || o.labelAr))
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {t('products.tierGroupEach', { option: o.labelEn || o.labelAr })}
                      </option>
                    ))}
                </select>
                <span className="mt-1 block text-ink-faint">{t('products.tierGroupHelp')}</span>
              </label>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="text-xs">
                {t('products.minQty')}
                <input
                  type="number"
                  min="2"
                  step="1"
                  value={form.minQty}
                  onChange={(e) => setForm({ ...form, minQty: e.target.value })}
                  className="mt-1 block w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                />
              </label>
              <label className="text-xs">
                {t('products.maxQty')}
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={form.maxQty}
                  onChange={(e) => setForm({ ...form, maxQty: e.target.value })}
                  className="mt-1 block w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                />
              </label>
            </div>
            <p className="mt-1 text-xs text-ink-faint">{t('products.limitsHelp', { max: SAFETY_MAX_QTY })}</p>
          </div>

          {countableInForm(form).some((o) => form.countedOptions.includes(o.id)) && !form.isPreorder ? (
            <div className="text-sm text-ink-soft">
              {editingId !== 'new' && products.find((p) => p.id === editingId) && isOptionCounted(products.find((p) => p.id === editingId)) && (
                <>
                  {t('products.countedNow')}
                  <CountedNumbers product={products.find((p) => p.id === editingId)} language={language} />
                </>
              )}
              <span className="mt-1 block text-xs text-ink-faint">{t('products.countedStockHint')}</span>
            </div>
          ) : editingId === 'new' ? (
          <label className="text-sm text-ink-soft">
              {t('products.startingStock')}
              <input
                type="number"
                min="0"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
              />
            </label>
          ) : (
            <div className="text-sm text-ink-soft">
              {t('products.stockNow', { n: products.find((p) => p.id === editingId)?.stock ?? 0 })}
              <span className="mt-1 block text-xs text-ink-faint">{t('products.stockHint')}</span>
            </div>
          )}

          <label className="text-sm text-ink-soft">
            {t('products.sku')}
            <input
              type="text"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
          </label>

          <label className="text-sm text-ink-soft">
            {t('products.shippingExtra')}
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.shippingExtra}
              onChange={(e) => setForm({ ...form, shippingExtra: e.target.value })}
              className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
            />
            <span className="mt-1 block text-xs text-ink-faint">
              {t('products.shippingExtraHint')}
            </span>
          </label>

          <ImageField
            label={t('products.imageUrl')}
            value={form.imageUrl}
            onChange={(url) => setForm({ ...form, imageUrl: url })}
          />

          <VideoField
            label={t('products.videoUrl')}
            help={t('products.videoHelp', { mb: MAX_VIDEO_MB })}
            value={form.videoUrl}
            onChange={(url) => setForm({ ...form, videoUrl: url })}
          />

          {/* more pictures (gallery) */}
          <div className="col-span-full rounded border border-ink/10 bg-white p-3">
            <p className="text-sm font-medium">{t('products.galleryTitle')}</p>
            <p className="mt-1 text-xs text-ink-faint">{t('products.galleryHelp')}</p>
            <div className="mt-3 space-y-3">
              {form.images.map((url, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="flex-1">
                    <ImageField
                      label={t('products.galleryN', { n: i + 1 })}
                      value={url}
                      onChange={(u) =>
                        setForm({ ...form, images: form.images.map((x, k) => (k === i ? u : x)) })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, images: form.images.filter((_, k) => k !== i) })}
                    className="pb-2 text-xs text-rust hover:underline"
                  >
                    {t('common.remove')}
                  </button>
                </div>
              ))}
            </div>
            {form.images.length < 8 && (
              <button
                type="button"
                onClick={() => setForm({ ...form, images: [...form.images, ''] })}
                className="mt-3 rounded border border-ink/15 px-3 py-1.5 text-sm hover:border-brass"
              >
                {t('products.addPicture')}
              </button>
            )}
          </div>

          {/* related products, e.g. extension plates sold on their own */}
          {products.filter((p) => p.id !== editingId).length > 0 && (
            <div className="col-span-full rounded border border-ink/10 bg-white p-3">
              <p className="text-sm font-medium">{t('products.relatedTitle')}</p>
              <p className="mt-1 text-xs text-ink-faint">{t('products.relatedHelp')}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {products
                  .filter((p) => p.id !== editingId)
                  .map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-sm text-ink-soft">
                      <input
                        type="checkbox"
                        checked={form.relatedIds.includes(p.id)}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            relatedIds: e.target.checked
                              ? [...form.relatedIds, p.id].slice(0, 6)
                              : form.relatedIds.filter((x) => x !== p.id),
                          })
                        }
                      />
                      {p.name?.[language] || p.name?.en}
                    </label>
                  ))}
              </div>
            </div>
          )}

          <OptionsEditor
            options={form.options}
            onChange={(options) => setForm({ ...form, options })}
            countedIds={form.isPreorder ? [] : form.countedOptions}
          />

          <div className="col-span-full rounded border border-ink/10 bg-white p-3">
            <p className="text-sm font-medium">{t('products.sellModeTitle')}</p>
            <div className="mt-2 flex flex-col gap-2 text-sm text-ink-soft">
              {[
                ['stock', 'products.sellStock'],
                ['made', 'products.sellMade'],
                ['stockThenMade', 'products.sellStockThenMade'],
              ].map(([mode, label]) => {
                const current = form.isPreorder ? 'made' : form.backorder ? 'stockThenMade' : 'stock';
                return (
                  <label key={mode} className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="sell-mode"
                      className="mt-1"
                      checked={current === mode}
                      onChange={() =>
                        setForm({ ...form, isPreorder: mode === 'made', backorder: mode === 'stockThenMade' })
                      }
                    />
                    <span>{t(label)}</span>
                  </label>
                );
              })}
            </div>

            {!form.isPreorder && countableInForm(form).length > 0 && (
              <div className="mt-4 border-t border-ink/10 pt-3">
                <p className="text-sm font-medium">{t('products.countTitle')}</p>
                <p className="mt-1 text-xs text-ink-faint">{t('products.countHelp')}</p>
                <div className="mt-2 flex flex-col gap-2 text-sm text-ink-soft">
                  {countableInForm(form).map((o) => {
                    const on = form.countedOptions.includes(o.id);
                    const full = !on && form.countedOptions.filter((id) => countableInForm(form).some((x) => x.id === id)).length >= MAX_COUNTED;
                    return (
                      <label key={o.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={full}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              countedOptions: e.target.checked
                                ? [...form.countedOptions, o.id]
                                : form.countedOptions.filter((id) => id !== o.id),
                            })
                          }
                        />
                        {(language === 'ar' ? o.labelAr : o.labelEn) || o.labelEn || o.labelAr}
                      </label>
                    );
                  })}
                </div>
                {editingId !== 'new' &&
                  countableInForm(form).some((o) => form.countedOptions.includes(o.id)) &&
                  !isOptionCounted(products.find((p) => p.id === editingId) || {}) && (
                    <p className="mt-2 rounded border border-brass/30 bg-brass/10 px-3 py-2 text-xs text-brass-dark">
                      {t('products.countWarn', { n: products.find((p) => p.id === editingId)?.stock ?? 0 })}
                    </p>
                  )}
              </div>
            )}
            {(form.isPreorder || form.backorder) && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="col-span-full text-sm text-ink-soft">
                  {t('products.preorderStyleLabel')}
                  <select
                    value={form.preorderStyle}
                    onChange={(e) => setForm({ ...form, preorderStyle: e.target.value })}
                    className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                  >
                    <option value="preorder">{t('products.preorderStylePre')}</option>
                    <option value="madeToOrder">{t('products.preorderStyleMade')}</option>
                  </select>
                </label>
                <label className="text-sm text-ink-soft">
                  {t('products.preorderMsgEn')}
                  <input
                    type="text"
                    placeholder={t('products.preorderPhEn')}
                    value={form.preorderMessageEn}
                    onChange={(e) =>
                      setForm({ ...form, preorderMessageEn: e.target.value })
                    }
                    className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                  />
                </label>
                <label className="text-sm text-ink-soft">
                  {t('products.preorderMsgAr')}
                  <input
                    type="text"
                    dir="rtl"
                    placeholder={t('products.preorderPhAr')}
                    value={form.preorderMessageAr}
                    onChange={(e) =>
                      setForm({ ...form, preorderMessageAr: e.target.value })
                    }
                    className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="col-span-full rounded border border-ink/10 bg-white p-3" data-category-featured>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-ink-soft">
                {t('products.categoryEn')}
                <input
                  type="text"
                  maxLength={40}
                  value={form.categoryEn}
                  onChange={(e) => setForm({ ...form, categoryEn: e.target.value })}
                  className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                />
              </label>
              <label className="text-sm text-ink-soft">
                {t('products.categoryAr')}
                <input
                  type="text"
                  dir="rtl"
                  maxLength={40}
                  value={form.categoryAr}
                  onChange={(e) => setForm({ ...form, categoryAr: e.target.value })}
                  className="mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                />
              </label>
            </div>
            <p className="mt-1 text-xs text-ink-faint">{t('products.categoryHelp')}</p>
            <label className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
              />
              {t('products.featuredCheck')}
            </label>
            <p className="mt-1 text-xs text-ink-faint">{t('products.featuredHelp')}</p>
            <label className="mt-3 block text-sm text-ink-soft">
              {t('products.homeOrderLabel')}
              <input
                type="number"
                min="1"
                max="999"
                step="1"
                inputMode="numeric"
                value={form.homeOrder}
                onChange={(e) => setForm({ ...form, homeOrder: e.target.value })}
                className="mt-1 block w-32 rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                data-home-order
              />
            </label>
            <p className="mt-1 text-xs text-ink-faint">{t('products.homeOrderHelp')}</p>
            <label className="mt-3 block text-sm text-ink-soft">
              {t('products.listOrderLabel')}
              <input
                type="number"
                min="1"
                max="999"
                step="1"
                inputMode="numeric"
                value={form.listOrder}
                onChange={(e) => setForm({ ...form, listOrder: e.target.value })}
                className="mt-1 block w-32 rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass"
                data-list-order
              />
            </label>
            <p className="mt-1 text-xs text-ink-faint">{t('products.listOrderHelp')}</p>
          </div>

          <div className="col-span-full rounded border border-ink/10 bg-white p-3">
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={form.comingSoon}
                onChange={(e) => setForm({ ...form, comingSoon: e.target.checked })}
              />
              {t('products.comingSoonCheck')}
            </label>
          </div>

          <div className="col-span-full rounded border border-ink/10 bg-white p-3">
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={form.wallDesigner}
                onChange={(e) => setForm({ ...form, wallDesigner: e.target.checked, colourQuantities: e.target.checked ? false : form.colourQuantities })}
              />
              {t('products.wallDesignerCheck')}
            </label>
            <p className="mt-1 text-xs text-ink-faint">{t('products.wallDesignerHelp')}</p>
          </div>

          <div className="col-span-full rounded border border-ink/10 bg-white p-3" data-colour-quantities-box>
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={form.colourQuantities}
                onChange={(e) =>
                  setForm({ ...form, colourQuantities: e.target.checked, wallDesigner: e.target.checked ? false : form.wallDesigner })
                }
              />
              {t('products.colourQuantitiesCheck')}
            </label>
            <p className="mt-1 text-xs text-ink-faint">{t('products.colourQuantitiesHelp')}</p>
          </div>

          {editingId !== 'new' && (
            <label className="col-span-full flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) =>
                  setForm({ ...form, isActive: e.target.checked })
                }
              />
              {t('products.visible')}
            </label>
          )}

          {error && <p className="col-span-full text-sm text-rust">{error}</p>}

          <div className="col-span-full flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded bg-ink px-4 py-2 text-sm text-paper transition hover:bg-brass disabled:opacity-60"
            >
              {saving ? t('common.saving') : t('common.save')}
            </button>
            <button
              type="button"
              onClick={cancelForm}
              className="rounded border border-ink/15 px-4 py-2 text-sm text-ink-soft hover:border-rust hover:text-rust"
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>

        {/* Computer: the live preview sits beside the form. */}
        {wide && (
          <aside className="sticky top-6 shrink-0">
            <PreviewPane slug={tenant.slug} product={draftProduct} productId={editingId} />
          </aside>
        )}
        </div>
      )}

      {!loading && products.some((p) => tracksStock(p) && p.stock <= LOW_STOCK_THRESHOLD) && (
        <p className="mb-4 rounded border border-brass/30 bg-brass/10 px-3 py-2 text-sm text-brass-dark">
          {t('products.lowBanner', {
            n: products.filter((p) => tracksStock(p) && p.stock <= LOW_STOCK_THRESHOLD)
              .length,
          })}
        </p>
      )}

      {loading ? (
        <p className="text-ink-soft">{t('common.loading')}</p>
      ) : loadFailed ? (
        <LoadError onRetry={refresh} />
      ) : products.length === 0 ? (
        <p className="text-ink-soft">
          {t('products.none')}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p, index) => (
            <div
              key={p.id}
              className="flex flex-col rounded-md border border-ink/10 bg-white p-4"
            >
              {p.imageUrl ? (
                // Update 75: the same resized, compressed copy the shop uses (about 12 KB, not the 100 KB original);
                // the first row loads at once, cards further down load when the page reaches them (the grey box keeps
                // the size, so nothing jumps).
                <img
                  src={optimizedImage(p.imageUrl, ADMIN_CARD_WIDTHS[1])}
                  srcSet={imageSrcSet(p.imageUrl, ADMIN_CARD_WIDTHS)}
                  sizes={ADMIN_CARD_SIZES}
                  alt={p.name?.[language] || p.name?.en}
                  loading={index < 6 ? 'eager' : 'lazy'}
                  decoding="async"
                  className="mb-3 h-40 w-full rounded bg-paper-dim object-cover"
                  data-admin-card-image
                />
              ) : (
                <div className="mb-3 flex h-40 w-full items-center justify-center rounded bg-paper-dim text-sm text-ink-faint">
                  {t('products.noImage')}
                </div>
              )}
              <div className="flex flex-1 items-start justify-between">
                <div>
                  <p className="font-medium">{p.name?.[language] || p.name?.en}</p>
                  <p className="text-sm text-ink-soft">
                    {t('products.priceStock', {
                      price: formatPrice(p.price, language),
                      stock: p.stock,
                    })}
                  </p>
                  {isOptionCounted(p) && <CountedNumbers product={p} language={language} />}
                  {p.packageQty > 0 && p.packagePrice > 0 && (
                    <p className="text-xs text-sage-dark">
                      {t('products.packageList', { n: p.packageQty, price: formatPrice(p.packagePrice, language) })}
                    </p>
                  )}
                  {(p.priceTiers || []).length > 0 && (
                    <p className="text-xs text-sage-dark">
                      {t('products.qtyPricesList', {
                        steps: p.priceTiers
                          .map((x) => `${x.minQty}+ → ${formatPrice(x.price, language)}`)
                          .join(' · '),
                      })}
                    </p>
                  )}
                  <p className="text-xs text-ink-faint">
                    {costs[p.id] !== null && costs[p.id] !== undefined
                      ? t('products.costLine', {
                          cost: formatPrice(costs[p.id], language),
                          profit: formatPrice(p.price - costs[p.id], language),
                        })
                      : t('products.noCost')}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {(p.featured === true || p.homeOrder > 0) && (
                    <span className="rounded bg-brass/15 px-2 py-0.5 text-xs text-brass-dark" data-home-order-badge>
                      {p.featured === true ? '★ ' : ''}
                      {p.homeOrder > 0 ? t('products.homeOrderBadge', { n: p.homeOrder }) : t('products.featuredBadge')}
                    </span>
                  )}
                  {p.listOrder > 0 && (
                    <span className="rounded bg-ink/10 px-2 py-0.5 text-xs text-ink-soft" data-list-order-badge>
                      {t('products.listOrderBadge', { n: p.listOrder })}
                    </span>
                  )}
                  {!p.isActive && (
                    <span className="rounded bg-paper-dim px-2 py-0.5 text-xs text-ink-faint">
                      {t('products.hidden')}
                    </span>
                  )}
                  {p.comingSoon === true && (
                    <span className="rounded bg-ink/10 px-2 py-0.5 text-xs text-ink-soft">
                      {t('storefront.comingSoon')}
                    </span>
                  )}
                  {p.backorder === true && !p.isPreorder && (
                    <span className="rounded bg-ink/10 px-2 py-0.5 text-xs text-ink-soft">
                      {t('products.stockThenMadeBadge')}
                    </span>
                  )}
                  {p.isPreorder && (
                    <span className="rounded bg-ink/10 px-2 py-0.5 text-xs text-ink-soft">
                      {t(p.preorderStyle === 'madeToOrder' ? 'storefront.madeToOrder' : 'storefront.preorder')}
                    </span>
                  )}
                  {tracksStock(p) && p.backorder !== true && p.stock <= 0 && (
                    <span className="rounded bg-rust/15 px-2 py-0.5 text-xs text-rust">
                      {t('storefront.outOfStock')}
                    </span>
                  )}
                  {tracksStock(p) && p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD && (
                    <span className="rounded bg-brass/15 px-2 py-0.5 text-xs text-brass-dark">
                      {t('products.lowStockBadge')}
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3 flex gap-3 text-sm">
                <button
                  onClick={() => startEdit(p)}
                  className="text-brass hover:underline"
                >
                  {t('common.edit')}
                </button>
                <button
                  onClick={() => handleDelete(p.id)}
                  className="text-rust hover:underline"
                >
                  {t('common.delete')}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-sm">
                <button
                  onClick={() => setStockPanel({ id: p.id, mode: 'restock' })}
                  className="text-brass hover:underline"
                >
                  {t('stock.addStock')}
                </button>
                <button
                  onClick={() => setStockPanel({ id: p.id, mode: 'adjust' })}
                  className="text-brass hover:underline"
                >
                  {t('stock.adjust')}
                </button>
                <Link to={`/admin/stock?product=${p.id}`} className="text-ink-soft hover:underline">
                  {t('stock.history')}
                </Link>
              </div>
              {stockPanel?.id === p.id && (
                <StockPanel
                  key={stockPanel.mode}
                  product={p}
                  cost={costs[p.id] ?? null}
                  mode={stockPanel.mode}
                  tenantId={tenant.id}
                  actor={actor}
                  log={log}
                  onClose={() => setStockPanel(null)}
                  onDone={async (message) => {
                    setStockPanel(null);
                    setStockMessage(message);
                    await refresh();
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {/* Phone / small screen: a button opens the preview full-screen. */}
      {editingId !== null && !wide && !previewOpen && (
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          className="fixed bottom-4 end-4 z-40 rounded-full bg-brass px-5 py-3 text-sm font-medium text-on-brass shadow-lg"
        >
          {t('settingsPage.previewShow')}
        </button>
      )}
      {editingId !== null && !wide && previewOpen && (
        <div className="fixed inset-0 z-50 overflow-auto bg-paper p-4">
          <PreviewPane
            slug={tenant.slug}
            product={draftProduct}
            productId={editingId}
            onClose={() => setPreviewOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
