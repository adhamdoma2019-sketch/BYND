import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTenant } from '../../context/TenantContext';
import { useLanguage } from '../../context/LanguageContext';
import { listProducts } from '../../firebase/products.service';
import OrderCounterBox from '../../components/admin/OrderCounterBox';
import { updateTenantSettings } from '../../firebase/tenants.service';
import AdminTopBar from '../../components/admin/AdminTopBar';
import LoadError from '../../components/admin/LoadError';
import ImageField from '../../components/admin/ImageField';
import AppearanceFields from '../../components/admin/AppearanceFields';
import ContactFields from '../../components/admin/ContactFields';
import { DEFAULT_ACCENT, DEFAULT_FONT, DEFAULT_RADIUS } from '../../utils/theme';
import { homeProductCount, homeCountChoices, ALL_HOME_PRODUCTS } from '../../utils/productList';
import { MAX_ANNOUNCEMENTS, MAX_HIGHLIGHTS, MAX_PAGE_CHARS, POLICY_PAGES } from '../../utils/storefront';
import {
  slideToForm,
  formToSlide,
  highlightToForm,
  pagesToForm,
  moreToForm,
  buildPublicSettings,
  emptyStory,
  storyToForm,
  MAX_STORY_TITLE,
  MAX_STORY_TEXT,
} from '../../utils/settingsForm';
import PreviewPane from '../../components/admin/PreviewPane';
import { usePreviewLayout } from '../../hooks/usePreviewLayout';
import { useAudit } from '../../hooks/useAudit';
import { fieldsOnly, stable } from '../../utils/audit';
import { getTenantPrivate, saveTenantPrivate } from '../../firebase/private.service';
import { findTelegramChats, sendTelegramTest } from '../../firebase/telegram.service';
import { buildBackup, backupToJson } from '../../firebase/backup.service';
import { downloadFile } from '../../utils/csv';
import {
  HERO_DEFAULT_SECONDS,
  HERO_MIN_SECONDS,
  HERO_MAX_SECONDS,
  HERO_FADE_MS,
} from '../../utils/constants';
import {
  CHECKOUT_FIELDS,
  NEVER_REQUIRED,
  resolveFieldSettings,
  CUSTOM_FIELD_TYPES,
  MAX_CUSTOM_FIELDS,
  parseOptions,
  optionsToText,
  FIELDS_VERSION,
} from '../../utils/checkoutFields';
import { GOVERNORATES, zoneGovernorates } from '../../utils/governorates';
import { shopPath } from '../../utils/shopPaths';

const MAX_SLIDES = 5;
const PREVIEW_TABS = ['appearance', 'banner', 'content', 'contact']; // tabs that change the home page

const emptySlide = () => ({
  imageUrl: '',
  headlineEn: '',
  headlineAr: '',
  subtextEn: '',
  subtextAr: '',
  ctaEn: '',
  ctaAr: '',
  productId: '',
});

// ----- Highlights ("why us" points), policy pages and extra top-bar messages -----
const emptyHighlight = () => ({ titleEn: '', titleAr: '', textEn: '', textAr: '' });

const newZoneId = () => 'z' + Math.random().toString(36).slice(2, 8);

const emptyZone = () => ({
  id: newZoneId(),
  nameEn: '',
  nameAr: '',
  price: '',
  freeAbove: '',
  active: true,
  governorates: [],
});

function zoneToForm(z) {
  return {
    id: z.id,
    nameEn: z.name?.en || '',
    nameAr: z.name?.ar || '',
    price: z.price ?? '',
    freeAbove: z.freeAbove ? z.freeAbove : '',
    active: z.active !== false,
    // Update 65: the governorates this area covers. An area saved before update 65 shows
    // the governorates it already gets from its name / id, so nothing changes for the customer.
    governorates: zoneGovernorates(z),
  };
}

function formToZone(f) {
  return {
    id: f.id,
    name: { en: f.nameEn.trim() || f.nameAr.trim(), ar: f.nameAr.trim() || f.nameEn.trim() },
    price: Number(f.price),
    freeAbove: f.freeAbove === '' ? null : Number(f.freeAbove),
    active: f.active,
    governorates: Array.isArray(f.governorates) ? f.governorates : [],
  };
}

const emptyCustomField = () => ({
  id: 'c' + Math.random().toString(36).slice(2, 8),
  labelEn: '',
  labelAr: '',
  type: 'text',
  optionsText: '',
  required: false,
  active: true,
});

function customToForm(f) {
  return {
    id: f.id,
    labelEn: f.label?.en || '',
    labelAr: f.label?.ar || '',
    type: f.type,
    optionsText: optionsToText(f.options),
    required: f.required === true,
    active: f.active !== false,
  };
}

function formToCustom(f) {
  return {
    id: f.id,
    label: {
      en: f.labelEn.trim() || f.labelAr.trim(),
      ar: f.labelAr.trim() || f.labelEn.trim(),
    },
    type: f.type,
    options: f.type === 'select' ? parseOptions(f.optionsText) : [],
    required: f.required,
    active: f.active,
  };
}

const inputClass =
  'mt-1 w-full rounded border border-ink/15 bg-white px-3 py-2 text-ink outline-none focus-visible:border-brass';

export default function Settings() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { tenant, reloadTenant } = useTenant();
  const log = useAudit(); // records who changed what (Activity log)

  const [tab, setTab] = useState('appearance');
  const [promoOnQty, setPromoOnQty] = useState(true);
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [appearance, setAppearance] = useState({
    mode: 'auto',
    font: DEFAULT_FONT,
    radius: DEFAULT_RADIUS,
    annEnabled: false,
    annTextEn: '',
    annTextAr: '',
    annLink: '',
    annMore: [], // extra top-bar messages
  });
  const [contact, setContact] = useState({
    whatsapp: '',
    phone: '',
    email: '',
    instagram: '',
    facebook: '',
    tiktok: '',
    addressEn: '',
    addressAr: '',
    floatingWhatsapp: false,
  });
  const tabClass = (name) => (tab === name ? '' : 'hidden');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoDarkUrl, setLogoDarkUrl] = useState('');
  const [heroTextStyle, setHeroTextStyle] = useState('card');
  const [homeProducts, setHomeProducts] = useState('4');
  const [highlights, setHighlights] = useState([]);
  const [story, setStory] = useState(emptyStory);
  const [pages, setPages] = useState(() => pagesToForm(undefined));
  const [slides, setSlides] = useState([]);
  const [seconds, setSeconds] = useState(HERO_DEFAULT_SECONDS);
  const [fade, setFade] = useState('normal');
  const [autoplay, setAutoplay] = useState(true);
  const [products, setProducts] = useState([]);
  const [fieldSettings, setFieldSettings] = useState(() => resolveFieldSettings(undefined));
  const [zones, setZones] = useState([]);
  const [customFields, setCustomFields] = useState([]);
  const [countryCode, setCountryCode] = useState('20');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [notifyLanguage, setNotifyLanguage] = useState('en');
  const [chats, setChats] = useState(null); // null = not searched yet
  const [alertMessage, setAlertMessage] = useState('');
  const [alertBusy, setAlertBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState('');
  const [lastBackup, setLastBackup] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [alertsFailed, setAlertsFailed] = useState(false);
  const [alertsTouched, setAlertsTouched] = useState(false);
  const wide = usePreviewLayout(); // computer: preview beside the form; phone: opens full-screen
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    setAccent(tenant.theme?.accent || DEFAULT_ACCENT);
    const a = tenant.appearance || {};
    setAppearance({
      mode: a.mode || 'auto',
      font: a.font || DEFAULT_FONT,
      radius: a.radius || DEFAULT_RADIUS,
      annEnabled: a.announcement?.enabled === true,
      annTextEn: a.announcement?.text?.en || '',
      annTextAr: a.announcement?.text?.ar || '',
      annLink: a.announcement?.link || '',
      annMore: (a.announcement?.more || []).slice(0, MAX_ANNOUNCEMENTS - 1).map(moreToForm),
    });
    const c = tenant.contact || {};
    setContact({
      whatsapp: c.whatsapp || '',
      phone: c.phone || '',
      email: c.email || '',
      instagram: c.instagram || '',
      facebook: c.facebook || '',
      tiktok: c.tiktok || '',
      addressEn: c.address?.en || '',
      addressAr: c.address?.ar || '',
      floatingWhatsapp: c.floatingWhatsapp === true,
    });
    setLogoUrl(tenant.brand?.logoUrl || '');
    setLogoDarkUrl(tenant.brand?.logoDarkUrl || '');
    setHeroTextStyle(tenant.hero?.textStyle === 'plain' ? 'plain' : 'card');
    setHighlights((tenant.highlights || []).slice(0, MAX_HIGHLIGHTS).map(highlightToForm));
    setHomeProducts(String(homeProductCount(tenant)));
    setStory(storyToForm(tenant.story));
    setPages(pagesToForm(tenant.pages));
    setSlides((tenant.hero?.slides || []).map(slideToForm));
    setSeconds(tenant.hero?.intervalSeconds || HERO_DEFAULT_SECONDS);
    setFade(tenant.hero?.fade || 'normal');
    setAutoplay(tenant.hero?.autoplay !== false);
    setFieldSettings(resolveFieldSettings(tenant.checkout?.fields, tenant.checkout?.fieldsVersion));
    setZones((tenant.shipping?.zones || []).map(zoneToForm));
    setCustomFields((tenant.checkout?.customFields || []).map(customToForm));
    setPromoOnQty(tenant.checkout?.promoOnQuantityPrices !== false);
    setCountryCode(tenant.defaultCountryCode || '20');
    setLastBackup(localStorage.getItem(`backup:${tenant.id}`));
    loadAlerts();
    listProducts(tenant.id).then(setProducts).catch(() => {});
  }, [tenant]);

  // The Telegram alert settings live in a private record. If it cannot be read, the
  // boxes would be blank and Save would wipe the real setup: so a failed read blocks
  // saving that part until it loads (or the owner types a chat id on purpose).
  function loadAlerts() {
    if (!tenant) return;
    setAlertsFailed(false);
    getTenantPrivate(tenant.id)
      .then((p) => {
        setTelegramChatId(p.telegramChatId || '');
        setNotifyLanguage(p.notifyLanguage === 'ar' ? 'ar' : 'en');
        setAlertsLoaded(true);
      })
      .catch(() => setAlertsFailed(true));
  }
  function changeChatId(value) {
    setAlertsTouched(true);
    setTelegramChatId(value);
  }

  function updateSlide(index, field, value) {
    setSlides((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)));
  }

  function moveSlide(index, direction) {
    setSlides((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }

  function setFieldFlag(key, flag, value) {
    setFieldSettings((prev) => {
      const next = { ...prev[key], [flag]: value };
      if (flag === 'show' && !value) next.required = false; // hidden can't be required
      return { ...prev, [key]: next };
    });
  }

  // Telegram: show a readable message for what the helper answered.
  function alertErrorText(result) {
    if (result.error === 'NOT_CONFIGURED') return t('settingsPage.alertNotConfigured');
    return t('settingsPage.alertTestFail');
  }

  async function handleFindChats() {
    setAlertMessage('');
    setAlertBusy(true);
    const result = await findTelegramChats();
    setAlertBusy(false);
    if (!result.ok) {
      setChats(null);
      setAlertMessage(alertErrorText(result));
      return;
    }
    setChats(result.chats);
  }

  async function handleSendTest() {
    setAlertMessage('');
    setAlertBusy(true);
    const result = await sendTelegramTest(telegramChatId, notifyLanguage);
    setAlertBusy(false);
    setAlertMessage(result.ok ? t('settingsPage.alertTestOk') : alertErrorText(result));
  }

  async function handleBackup() {
    setBackupMessage('');
    setBackupBusy(true);
    try {
      const backup = await buildBackup(tenant);
      downloadFile(
        `${tenant.slug}-backup-${new Date().toISOString().slice(0, 10)}.json`,
        backupToJson(backup),
        'application/json;charset=utf-8'
      );
      const now = new Date().toISOString();
      localStorage.setItem(`backup:${tenant.id}`, now);
      setLastBackup(now);
      setBackupMessage(t('settingsPage.backupDone'));
    } catch {
      setBackupMessage(t('settingsPage.backupFailed'));
    } finally {
      setBackupBusy(false);
    }
  }

  function updateCustom(index, field, value) {
    setCustomFields((prev) => prev.map((f, i) => (i === index ? { ...f, [field]: value } : f)));
  }

  function moveCustom(index, direction) {
    setCustomFields((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }

  function updateZone(index, field, value) {
    setZones((prev) => prev.map((z, i) => (i === index ? { ...z, [field]: value } : z)));
  }

  // Update 65: which governorates this delivery area covers.
  function toggleZoneGovernorate(index, key, on) {
    setZones((prev) =>
      prev.map((z, i) => {
        if (i !== index) return z;
        const keys = Array.isArray(z.governorates) ? z.governorates : [];
        return {
          ...z,
          governorates: on ? [...new Set([...keys, key])] : keys.filter((k) => k !== key),
        };
      })
    );
  }

  function removeSlide(index) {
    setSlides((prev) => prev.filter((_, i) => i !== index));
  }

  // The values currently in the form. The live preview and "Save settings" both use them.
  const formValues = {
    accent,
    appearance,
    contact,
    logoUrl,
    logoDarkUrl,
    slides,
    seconds,
    fade,
    autoplay,
    heroTextStyle,
    homeProducts,
    highlights,
    story,
    pages,
  };

  async function handleSave(e) {
    e.preventDefault();
    setError('');
    setMessage('');

    const urls = [logoUrl, logoDarkUrl, ...slides.map((s) => s.imageUrl), ...story.images].filter((u) => u.trim());
    if (urls.some((u) => !/^https:\/\//i.test(u.trim()))) {
      setError(t('settingsPage.errHttps'));
      return;
    }

    if (
      zones.some(
        (z) =>
          !(z.nameEn.trim() || z.nameAr.trim()) ||
          z.price === '' ||
          Number(z.price) < 0 ||
          (z.freeAbove !== '' && Number(z.freeAbove) < 0)
      )
    ) {
      setError(t('settingsPage.errZone'));
      return;
    }

    if (
      customFields.some(
        (f) =>
          !(f.labelEn.trim() || f.labelAr.trim()) ||
          (f.type === 'select' && parseOptions(f.optionsText).length === 0)
      )
    ) {
      setError(t('settingsPage.errCustom'));
      return;
    }

    // What customers see on the home page (the preview uses exactly the same function).
    const publicSettings = buildPublicSettings(formValues);
    const safeSeconds = publicSettings.hero.intervalSeconds;
    const moreToSave = publicSettings.appearance.announcement.more;
    const highlightsToSave = publicSettings.highlights;
    const pagesToSave = publicSettings.pages;

    setSaving(true);
    try {
      if (alertsLoaded || alertsTouched) {
        await saveTenantPrivate(tenant.id, { telegramChatId, notifyLanguage });
      }
      await updateTenantSettings(tenant.id, {
        defaultCountryCode: String(countryCode).replace(/\D/g, '') || '20',
        theme: publicSettings.theme,
        appearance: publicSettings.appearance,
        contact: publicSettings.contact,
        brand: publicSettings.brand,
        hero: publicSettings.hero,
        highlights: publicSettings.highlights,
        story: publicSettings.story,
        homeProductCount: publicSettings.homeProductCount,
        pages: publicSettings.pages,
        checkout: {
          fields: fieldSettings,
          // what the owner saved here is exactly what he sees from now on (update 65)
          fieldsVersion: FIELDS_VERSION,
          customFields: customFields.map(formToCustom),
          // Do promo codes also apply to items that have a quantity price? (default: yes)
          promoOnQuantityPrices: promoOnQty,
        },
        shipping: { zones: zones.map(formToZone) },
      });
      // Note which parts of the settings were changed (compared with what was saved before).
      const saved = stable;
      const changed = [];
      if ((tenant.theme?.accent || DEFAULT_ACCENT) !== accent) changed.push('accent');
      const before = tenant.appearance || {};
      if (
        (before.mode || 'auto') !== appearance.mode ||
        (before.font || DEFAULT_FONT) !== appearance.font ||
        (before.radius || DEFAULT_RADIUS) !== appearance.radius
      ) changed.push('appearance');
      if (
        (before.announcement?.enabled === true) !== appearance.annEnabled ||
        (before.announcement?.text?.en || '') !== appearance.annTextEn.trim() ||
        saved(before.announcement?.more || []) !== saved(moreToSave)
      ) changed.push('announcement');
      const cBefore = tenant.contact || {};
      if (
        ['whatsapp', 'phone', 'email', 'instagram', 'facebook', 'tiktok'].some(
          (k) => (cBefore[k] || '') !== contact[k].trim()
        ) ||
        (cBefore.floatingWhatsapp === true) !== contact.floatingWhatsapp ||
        (cBefore.address?.en || '') !== contact.addressEn.trim()
      ) changed.push('contact');
      if (
        (tenant.brand?.logoUrl || '') !== logoUrl.trim() ||
        (tenant.brand?.logoDarkUrl || '') !== logoDarkUrl.trim()
      ) changed.push('logo');
      if (saved(tenant.highlights || []) !== saved(highlightsToSave)) changed.push('highlights');
      if (saved(tenant.story || {}) !== saved(publicSettings.story)) changed.push('story');
      if (homeProductCount(tenant) !== publicSettings.homeProductCount && !changed.includes('banner')) changed.push('banner');
      if (saved(tenant.pages || {}) !== saved(pagesToSave)) changed.push('pages');
      if (saved(tenant.hero?.slides || []) !== saved(slides.map(formToSlide)) ||
          (tenant.hero?.intervalSeconds || HERO_DEFAULT_SECONDS) !== safeSeconds ||
          (tenant.hero?.fade || 'normal') !== fade ||
          (tenant.hero?.autoplay !== false) !== autoplay ||
          (tenant.hero?.textStyle === 'plain' ? 'plain' : 'card') !== heroTextStyle) changed.push('banner');
      if (
        saved(resolveFieldSettings(tenant.checkout?.fields, tenant.checkout?.fieldsVersion)) !== saved(fieldSettings) ||
        (tenant.checkout?.promoOnQuantityPrices !== false) !== promoOnQty
      ) changed.push('checkoutForm');
      if (saved(tenant.checkout?.customFields || []) !== saved(customFields.map(formToCustom))) changed.push('customFields');
      if (saved(tenant.shipping?.zones || []) !== saved(zones.map(formToZone))) changed.push('shipping');
      if ((tenant.defaultCountryCode || '20') !== (String(countryCode).replace(/\D/g, '') || '20')) changed.push('phoneCode');
      if (changed.length > 0) {
        log({
          action: 'settings.update',
          entityType: 'settings',
          entityLabel: '',
          changes: fieldsOnly(changed),
        });
      }
      setSeconds(safeSeconds);
      reloadTenant();
      setMessage(t('settingsPage.saved'));
    } catch {
      setError(t('settingsPage.errSave'));
    } finally {
      setSaving(false);
    }
  }

  if (!tenant) return null;

  // The preview shows the shop's home page, so it is offered on the tabs that change it.
  const previewTab = PREVIEW_TABS.includes(tab);
  const showSide = wide && previewTab;

  return (
    <div className="min-h-screen px-6 py-10">
      <AdminTopBar />
      <h1 className="mb-8 font-display text-2xl font-semibold">
        {t('admin.settings')}
      </h1>

      <div className={showSide ? 'flex items-start gap-8' : ''}>
      <form onSubmit={handleSave} className="min-w-0 max-w-3xl flex-1 space-y-10">
        <div role="tablist" className="-mt-2 flex flex-wrap gap-2 border-b border-ink/10 pb-3">
          {['appearance', 'banner', 'content', 'checkout', 'shipping', 'contact', 'alerts', 'backup'].map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              onClick={() => setTab(name)}
              className={
                'rounded px-3 py-1.5 text-sm transition ' +
                (tab === name ? 'bg-ink text-paper' : 'text-ink-soft hover:bg-paper-soft')
              }
            >
              {t(`settingsPage.tab_${name}`)}
            </button>
          ))}
        </div>
        {/* ---------- Look: light/dark, colour, fonts, corners, top bar ---------- */}
        <section className={tabClass('appearance')}>
          <AppearanceFields
            accent={accent}
            onAccent={setAccent}
            value={appearance}
            onChange={setAppearance}
          />
        </section>

        {/* ---------- Logo ---------- */}
        <section className={tabClass('appearance')}>
          <h2 className="font-display text-lg font-medium">
            {t('settingsPage.logoTitle')}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.logoHelp')}</p>
          <div className="mt-3">
            <ImageField
              label={t('settingsPage.logoLink')}
              value={logoUrl}
              onChange={setLogoUrl}
            />
          </div>
          <p className="mt-5 text-sm text-ink-soft">{t('settingsPage.logoDarkHelp')}</p>
          <div className="mt-3">
            <ImageField
              label={t('settingsPage.logoDarkLink')}
              value={logoDarkUrl}
              onChange={setLogoDarkUrl}
            />
          </div>
        </section>

        {/* ---------- Banner slides ---------- */}
        <section className={tabClass('banner')}>
          <h2 className="font-display text-lg font-medium">
            {t('settingsPage.bannerTitle')}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            {t('settingsPage.bannerHelp', { max: MAX_SLIDES })}
          </p>

          {/* Timing */}
          <div className="mt-4 rounded-md border border-ink/10 bg-paper-soft p-4">
            <p className="text-sm font-medium">{t('settingsPage.timingTitle')}</p>
            <label className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={autoplay}
                onChange={(e) => setAutoplay(e.target.checked)}
              />
              {t('settingsPage.autoplay')}
            </label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-ink-soft">
                {t('settingsPage.stayFor')}
                <input
                  type="number"
                  min={HERO_MIN_SECONDS}
                  max={HERO_MAX_SECONDS}
                  step="1"
                  value={seconds}
                  onChange={(e) => setSeconds(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="text-sm text-ink-soft">
                {t('settingsPage.fadeSpeed')}
                <select
                  value={fade}
                  onChange={(e) => setFade(e.target.value)}
                  className={inputClass}
                >
                  {Object.keys(HERO_FADE_MS).map((key) => (
                    <option key={key} value={key}>
                      {t(
                        `settingsPage.fade${key.charAt(0).toUpperCase() + key.slice(1)}`
                      )}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-ink-faint">
              {t('settingsPage.timingNote')}
            </p>
          </div>

          {/* Text style */}
          <div className="mt-4 rounded-md border border-ink/10 bg-paper-soft p-4">
            <p className="text-sm font-medium">{t('settingsPage.heroStyleTitle')}</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {['card', 'plain'].map((style) => (
                <label
                  key={style}
                  className={
                    'cursor-pointer rounded border px-4 py-3 text-sm ' +
                    (heroTextStyle === style ? 'border-ink bg-paper' : 'border-ink/15')
                  }
                >
                  <input
                    type="radio"
                    name="heroTextStyle"
                    checked={heroTextStyle === style}
                    onChange={() => setHeroTextStyle(style)}
                    className="sr-only"
                  />
                  <span className="font-medium">{t(`settingsPage.heroStyle_${style}`)}</span>
                  <span className="block text-xs text-ink-faint">{t(`settingsPage.heroStyle_${style}_help`)}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-5">
            {slides.map((s, i) => (
              <div
                key={i}
                className="rounded-md border border-ink/10 bg-paper-soft p-4"
              >
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-medium">
                    {t('settingsPage.slide', { n: i + 1 })}
                  </p>
                  <div className="flex gap-3 text-sm">
                    <button
                      type="button"
                      onClick={() => moveSlide(i, -1)}
                      disabled={i === 0}
                      className="text-brass hover:underline disabled:opacity-40"
                    >
                      {t('settingsPage.up')}
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSlide(i, 1)}
                      disabled={i === slides.length - 1}
                      className="text-brass hover:underline disabled:opacity-40"
                    >
                      {t('settingsPage.down')}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSlide(i)}
                      className="text-rust hover:underline"
                    >
                      {t('common.remove')}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="col-span-full">
                    <ImageField
                      label={t('settingsPage.picLink')}
                      value={s.imageUrl}
                      onChange={(url) => updateSlide(i, 'imageUrl', url)}
                    />
                  </div>
                  {s.imageUrl && (
                    <img
                      src={s.imageUrl}
                      alt=""
                      className="col-span-full h-32 w-full rounded object-cover"
                    />
                  )}

                  {/* Update 64: a big box, so the shop can press Enter and choose where the line
                      ends (MOVE. ACHIEVE. on one line, REPEAT. on the next). The shop shows the
                      lines exactly as typed. */}
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.headEn')}
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={s.headlineEn}
                      onChange={(e) => updateSlide(i, 'headlineEn', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.headAr')}
                    <textarea
                      rows={2}
                      dir="rtl"
                      value={s.headlineAr}
                      onChange={(e) => updateSlide(i, 'headlineAr', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <p className="col-span-full -mt-1 text-xs text-ink-faint">
                    {t('settingsPage.headLinesHelp')}
                  </p>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.subEn')}
                    <input
                      type="text"
                      dir="ltr"
                      value={s.subtextEn}
                      onChange={(e) => updateSlide(i, 'subtextEn', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.subAr')}
                    <input
                      type="text"
                      dir="rtl"
                      value={s.subtextAr}
                      onChange={(e) => updateSlide(i, 'subtextAr', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.ctaEn')}
                    <input
                      type="text"
                      dir="ltr"
                      placeholder={t('settingsPage.ctaPhEn')}
                      value={s.ctaEn}
                      onChange={(e) => updateSlide(i, 'ctaEn', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.ctaAr')}
                    <input
                      type="text"
                      dir="rtl"
                      placeholder={t('settingsPage.ctaPhAr')}
                      value={s.ctaAr}
                      onChange={(e) => updateSlide(i, 'ctaAr', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="col-span-full text-sm text-ink-soft">
                    {t('settingsPage.goes')}
                    <select
                      value={s.productId}
                      onChange={(e) => updateSlide(i, 'productId', e.target.value)}
                      className={inputClass}
                    >
                      <option value="">{t('settingsPage.goesAll')}</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {t('settingsPage.goesProduct', {
                            name: p.name?.[language] || p.name?.en,
                          })}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            ))}
          </div>

          {slides.length < MAX_SLIDES && (
            <button
              type="button"
              onClick={() => setSlides((prev) => [...prev, emptySlide()])}
              className="mt-4 rounded border border-ink/15 px-4 py-2 text-sm hover:border-brass"
            >
              {t('settingsPage.addSlide')}
            </button>
          )}

          {/* How many products the home page shows (update 57) */}
          <div className="mt-8 rounded-md border border-ink/10 bg-paper-soft p-4" data-home-products>
            <p className="text-sm font-medium">{t('settingsPage.homeProductsTitle')}</p>
            <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.homeProductsHelp')}</p>
            <select
              value={homeProducts}
              onChange={(e) => setHomeProducts(e.target.value)}
              className={inputClass + ' sm:max-w-xs'}
              aria-label={t('settingsPage.homeProductsTitle')}
            >
              {homeCountChoices(products.filter((p) => p.isActive !== false).length, homeProducts).map((c) => (
                <option key={c} value={String(c)}>
                  {c === 0
                    ? t('settingsPage.homeProductsNone')
                    : c === ALL_HOME_PRODUCTS
                      ? t('settingsPage.homeProductsAll')
                      : c === 1
                        ? t('settingsPage.homeProductsOne')
                        : t('settingsPage.homeProductsOption', { n: c })}
                </option>
              ))}
            </select>
          </div>
        
        </section>

        {/* ---------- Shop content: highlights + text pages ---------- */}
        <section className={tabClass('content') + ' space-y-10'}>
          <div>
            <h2 className="font-display text-lg font-medium">{t('settingsPage.highlightsTitle')}</h2>
            <p className="mt-1 text-sm text-ink-soft">
              {t('settingsPage.highlightsHelp', { max: MAX_HIGHLIGHTS })}
            </p>
            <div className="mt-4 space-y-4">
              {highlights.map((h, i) => (
                <div key={i} className="rounded-md border border-ink/10 bg-paper-soft p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-medium">{t('settingsPage.highlightN', { n: i + 1 })}</p>
                    <button
                      type="button"
                      onClick={() => setHighlights((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-sm text-rust hover:underline"
                    >
                      {t('common.remove')}
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      ['titleEn', 'highlightTitleEn', 'ltr', 60],
                      ['titleAr', 'highlightTitleAr', 'rtl', 60],
                      ['textEn', 'highlightTextEn', 'ltr', 120],
                      ['textAr', 'highlightTextAr', 'rtl', 120],
                    ].map(([field, label, dir, max]) => (
                      <label key={field} className="text-sm text-ink-soft">
                        {t(`settingsPage.${label}`)}
                        <input
                          type="text"
                          dir={dir}
                          maxLength={max}
                          value={h[field]}
                          onChange={(e) =>
                            setHighlights((prev) =>
                              prev.map((x, idx) => (idx === i ? { ...x, [field]: e.target.value } : x))
                            )
                          }
                          className={inputClass}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {highlights.length < MAX_HIGHLIGHTS && (
              <button
                type="button"
                onClick={() => setHighlights((prev) => [...prev, emptyHighlight()])}
                className="mt-4 rounded border border-ink/15 px-4 py-2 text-sm hover:border-brass"
              >
                {t('settingsPage.addHighlight')}
              </button>
            )}
          </div>

          <div>
            <h2 className="font-display text-lg font-medium">{t('settingsPage.storyTitle')}</h2>
            <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.storyHelp')}</p>
            <div className="mt-4 rounded-md border border-ink/10 bg-paper-soft p-4" data-story-form>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ['titleEn', 'storyTitleEn', 'ltr', MAX_STORY_TITLE, false],
                  ['titleAr', 'storyTitleAr', 'rtl', MAX_STORY_TITLE, false],
                  ['textEn', 'storyTextEn', 'ltr', MAX_STORY_TEXT, true],
                  ['textAr', 'storyTextAr', 'rtl', MAX_STORY_TEXT, true],
                ].map(([field, label, dir, max, multi]) => (
                  <label key={field} className="text-sm text-ink-soft">
                    {t(`settingsPage.${label}`)}
                    {multi ? (
                      <textarea
                        dir={dir}
                        rows={4}
                        maxLength={max}
                        value={story[field]}
                        onChange={(e) => setStory((prev) => ({ ...prev, [field]: e.target.value }))}
                        className={inputClass}
                      />
                    ) : (
                      <input
                        type="text"
                        dir={dir}
                        maxLength={max}
                        value={story[field]}
                        onChange={(e) => setStory((prev) => ({ ...prev, [field]: e.target.value }))}
                        className={inputClass}
                      />
                    )}
                    <span className="mt-1 block text-xs text-ink-faint">{story[field].length} / {max}</span>
                  </label>
                ))}
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {story.images.map((url, i) => (
                  <ImageField
                    key={i}
                    label={t('settingsPage.storyPhotoN', { n: i + 1 })}
                    value={url}
                    onChange={(v) => setStory((prev) => ({ ...prev, images: prev.images.map((x, idx) => (idx === i ? v : x)) }))}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <h2 className="font-display text-lg font-medium">{t('settingsPage.pagesTitle')}</h2>
            <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.pagesHelp')}</p>
            <div className="mt-4 space-y-5">
              {POLICY_PAGES.map((id) => (
                <div key={id} className="rounded-md border border-ink/10 bg-paper-soft p-4">
                  <p className="text-sm font-medium">{t(`policies.${id}`)}</p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {[
                      ['en', 'pageBodyEn', 'ltr'],
                      ['ar', 'pageBodyAr', 'rtl'],
                    ].map(([lang, label, dir]) => (
                      <label key={lang} className="text-sm text-ink-soft">
                        {t(`settingsPage.${label}`)}
                        <textarea
                          rows={6}
                          dir={dir}
                          maxLength={MAX_PAGE_CHARS}
                          value={pages[id][lang]}
                          onChange={(e) =>
                            setPages((prev) => ({ ...prev, [id]: { ...prev[id], [lang]: e.target.value } }))
                          }
                          className={inputClass}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- Checkout form ---------- */}
        <section className={tabClass('checkout')}>
          <h2 className="font-display text-lg font-medium">
            {t('settingsPage.checkoutTitle')}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.checkoutHelp')}</p>
          <div className="mt-4 overflow-x-auto rounded-md border border-ink/10 bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink/10 text-start text-ink-soft">
                  <th className="px-4 py-2 text-start font-medium">{t('settingsPage.colField')}</th>
                  <th className="px-4 py-2 text-center font-medium">{t('settingsPage.colShow')}</th>
                  <th className="px-4 py-2 text-center font-medium">{t('settingsPage.colRequired')}</th>
                </tr>
              </thead>
              <tbody>
                {CHECKOUT_FIELDS.map((f) => {
                  const s = fieldSettings[f.key];
                  return (
                    <tr key={f.key} className="border-b border-ink/5 last:border-0">
                      <td className="px-4 py-2">{t(`checkoutFields.${f.key}`)}</td>
                      <td className="px-4 py-2 text-center">
                        {f.locked ? (
                          <span className="text-xs text-ink-faint">{t('settingsPage.always')}</span>
                        ) : (
                          <input
                            type="checkbox"
                            checked={s.show}
                            onChange={(e) => setFieldFlag(f.key, 'show', e.target.checked)}
                            aria-label={`${t('settingsPage.colShow')} ${t(`checkoutFields.${f.key}`)}`}
                          />
                        )}
                      </td>
                      <td className="px-4 py-2 text-center">
                        {f.locked ? (
                          <span className="text-xs text-ink-faint">{t('settingsPage.always')}</span>
                        ) : NEVER_REQUIRED.includes(f.key) ? (
                          <span className="text-xs text-ink-faint" data-never-required>{t('settingsPage.never')}</span>
                        ) : (
                          <input
                            type="checkbox"
                            checked={s.required}
                            disabled={!s.show}
                            onChange={(e) => setFieldFlag(f.key, 'required', e.target.checked)}
                            aria-label={`${t('settingsPage.colRequired')} ${t(`checkoutFields.${f.key}`)}`}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* ----- promo codes and quantity prices ----- */}
          <h3 className="mt-8 font-display text-base font-medium">{t('settingsPage.promoQtyTitle')}</h3>
          <label className="mt-2 flex items-start gap-2 text-sm text-ink-soft">
            <input
              type="checkbox"
              className="mt-1"
              checked={promoOnQty}
              onChange={(e) => setPromoOnQty(e.target.checked)}
            />
            <span>
              {t('settingsPage.promoQtyLabel')}
              <span className="mt-1 block text-xs text-ink-faint">{t('settingsPage.promoQtyHelp')}</span>
            </span>
          </label>

          {/* ----- the shop's own extra fields ----- */}
          <h3 className="mt-8 font-display text-base font-medium">
            {t('settingsPage.customTitle')}
          </h3>
          <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.customHelp')}</p>

          <div className="mt-4 space-y-4">
            {customFields.map((f, i) => (
              <div key={f.id} className="rounded-md border border-ink/10 bg-paper-soft p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-medium">{t('settingsPage.fieldN', { n: i + 1 })}</p>
                  <div className="flex gap-3 text-sm">
                    <button
                      type="button"
                      onClick={() => moveCustom(i, -1)}
                      disabled={i === 0}
                      className="text-brass hover:underline disabled:opacity-40"
                    >
                      {t('settingsPage.up')}
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCustom(i, 1)}
                      disabled={i === customFields.length - 1}
                      className="text-brass hover:underline disabled:opacity-40"
                    >
                      {t('settingsPage.down')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCustomFields((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      className="text-rust hover:underline"
                    >
                      {t('common.remove')}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.labelEn')}
                    <input
                      type="text"
                      dir="ltr"
                      value={f.labelEn}
                      onChange={(e) => updateCustom(i, 'labelEn', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.labelAr')}
                    <input
                      type="text"
                      dir="rtl"
                      value={f.labelAr}
                      onChange={(e) => updateCustom(i, 'labelAr', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.fieldType')}
                    <select
                      value={f.type}
                      onChange={(e) => updateCustom(i, 'type', e.target.value)}
                      className={inputClass}
                    >
                      {CUSTOM_FIELD_TYPES.map((ty) => (
                        <option key={ty} value={ty}>
                          {t(`settingsPage.type_${ty}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-col justify-end gap-2 text-sm text-ink-soft">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={f.required}
                        onChange={(e) => updateCustom(i, 'required', e.target.checked)}
                      />
                      {t('settingsPage.colRequired')}
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={f.active}
                        onChange={(e) => updateCustom(i, 'active', e.target.checked)}
                      />
                      {t('settingsPage.fieldActive')}
                    </label>
                  </div>
                  {f.type === 'select' && (
                    <label className="col-span-full text-sm text-ink-soft">
                      {t('settingsPage.optionsLabel')}
                      <textarea
                        rows={4}
                        value={f.optionsText}
                        onChange={(e) => updateCustom(i, 'optionsText', e.target.value)}
                        className={inputClass}
                      />
                      <span className="mt-1 block text-xs text-ink-faint">
                        {t('settingsPage.optionsHint')}
                      </span>
                    </label>
                  )}
                </div>
              </div>
            ))}
          </div>

          {customFields.length < MAX_CUSTOM_FIELDS && (
            <button
              type="button"
              onClick={() => setCustomFields((prev) => [...prev, emptyCustomField()])}
              className="mt-4 rounded border border-ink/15 px-4 py-2 text-sm hover:border-brass"
            >
              {t('settingsPage.addField')}
            </button>
          )}
          {/* Order numbers (update 74, owner only: this whole page is the owner's) */}
          <OrderCounterBox />
        </section>

        {/* ---------- Shipping zones ---------- */}
        <section className={tabClass('shipping')}>
          <h2 className="font-display text-lg font-medium">
            {t('settingsPage.shippingTitle')}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.shippingHelp')}</p>

          <div className="mt-4 space-y-4">
            {zones.map((z, i) => (
              <div key={z.id} className="rounded-md border border-ink/10 bg-paper-soft p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-medium">{t('settingsPage.zoneN', { n: i + 1 })}</p>
                  <button
                    type="button"
                    onClick={() => setZones((prev) => prev.filter((_, idx) => idx !== i))}
                    className="text-sm text-rust hover:underline"
                  >
                    {t('common.remove')}
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.zoneNameEn')}
                    <input
                      type="text"
                      dir="ltr"
                      value={z.nameEn}
                      onChange={(e) => updateZone(i, 'nameEn', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.zoneNameAr')}
                    <input
                      type="text"
                      dir="rtl"
                      value={z.nameAr}
                      onChange={(e) => updateZone(i, 'nameAr', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.zonePrice')}
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={z.price}
                      onChange={(e) => updateZone(i, 'price', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="text-sm text-ink-soft">
                    {t('settingsPage.zoneFreeAbove')}
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={z.freeAbove}
                      onChange={(e) => updateZone(i, 'freeAbove', e.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <label className="col-span-full flex items-center gap-2 text-sm text-ink-soft">
                    <input
                      type="checkbox"
                      checked={z.active}
                      onChange={(e) => updateZone(i, 'active', e.target.checked)}
                    />
                    {t('settingsPage.zoneActive')}
                  </label>

                  {/* Update 65: the governorates this area delivers to. The customer picks a
                      governorate at checkout and this area's price is used. */}
                  <div className="col-span-full rounded border border-ink/10 bg-white p-3">
                    <p className="text-sm font-medium">
                      {t('settingsPage.zoneGovernorates', { count: z.governorates.length })}
                    </p>
                    <p className="mt-1 text-xs text-ink-faint">
                      {t('settingsPage.zoneGovernoratesHelp')}
                    </p>
                    {z.governorates.length === 0 && (
                      <p className="mt-1 text-xs text-ink-soft" data-zone-no-governorates>
                        {t('settingsPage.zoneGovernoratesNone')}
                      </p>
                    )}
                    <div className="mt-2 grid max-h-56 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto sm:grid-cols-3">
                      {GOVERNORATES.map((g) => (
                        <label
                          key={g.key}
                          className="flex items-center gap-1.5 text-xs text-ink-soft"
                        >
                          <input
                            type="checkbox"
                            checked={z.governorates.includes(g.key)}
                            onChange={(e) => toggleZoneGovernorate(i, g.key, e.target.checked)}
                          />
                          {t(`governorates.${g.key}`, { defaultValue: g[language] || g.en })}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setZones((prev) => [...prev, emptyZone()])}
            className="mt-4 rounded border border-ink/15 px-4 py-2 text-sm hover:border-brass"
          >
            {t('settingsPage.addZone')}
          </button>
        </section>

        {/* ---------- Contact ---------- */}
        <section className={tabClass('contact')}>
          <ContactFields value={contact} onChange={setContact} />
        </section>

        {/* ---------- Order alerts + WhatsApp ---------- */}
        <section className={tabClass('alerts')}>
          <h2 className="font-display text-lg font-medium">
            {t('settingsPage.alertsTitle')}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.alertsHelp')}</p>
          <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.alertsSteps')}</p>

          {alertsFailed && !alertsLoaded && (
            <div className="mt-3">
              <LoadError message={t('settingsPage.privateLoadFailed')} onRetry={loadAlerts} />
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-ink-soft">
              {t('settingsPage.chatId')}
              <input
                type="text"
                dir="ltr"
                value={telegramChatId}
                onChange={(e) => changeChatId(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="text-sm text-ink-soft">
              {t('settingsPage.alertLang')}
              <select
                value={notifyLanguage}
                onChange={(e) => setNotifyLanguage(e.target.value)}
                className={inputClass}
              >
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleFindChats}
              disabled={alertBusy}
              className="rounded border border-ink/15 px-4 py-2 text-sm hover:border-brass disabled:opacity-60"
            >
              {t('settingsPage.findChats')}
            </button>
            <button
              type="button"
              onClick={handleSendTest}
              disabled={alertBusy || !telegramChatId.trim()}
              className="rounded border border-ink/15 px-4 py-2 text-sm hover:border-brass disabled:opacity-60"
            >
              {t('settingsPage.sendTest')}
            </button>
          </div>

          {chats && (
            <div className="mt-3 text-sm">
              {chats.length === 0 ? (
                <p className="text-ink-soft">{t('settingsPage.noChats')}</p>
              ) : (
                <>
                  <p className="text-ink-soft">{t('settingsPage.pickChat')}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {chats.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          changeChatId(c.id);
                          setChats(null);
                        }}
                        className="rounded border border-ink/15 bg-white px-3 py-1.5 hover:border-brass"
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {alertMessage && <p className="mt-3 text-sm text-ink-soft">{alertMessage}</p>}

          <label className="mt-6 block max-w-xs text-sm text-ink-soft">
            {t('settingsPage.phoneCode')}
            <input
              type="text"
              dir="ltr"
              inputMode="numeric"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className={inputClass}
            />
            <span className="mt-1 block text-xs text-ink-faint">
              {t('settingsPage.phoneCodeHint')}
            </span>
          </label>
        </section>

        {/* ---------- Backup ---------- */}
        <section className={tabClass('backup')}>
          <h2 className="font-display text-lg font-medium">{t('settingsPage.backupTitle')}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t('settingsPage.backupHelp')}</p>
          <button
            type="button"
            onClick={handleBackup}
            disabled={backupBusy}
            className="mt-3 rounded border border-ink/15 px-4 py-2 text-sm hover:border-brass disabled:opacity-60"
          >
            {backupBusy ? t('settingsPage.backupWorking') : t('settingsPage.backupBtn')}
          </button>
          <p className="mt-2 text-xs text-ink-faint">
            {lastBackup
              ? t('settingsPage.backupLast', {
                  date: new Date(lastBackup).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-GB'),
                })
              : t('settingsPage.backupNever')}
          </p>
          {backupMessage && <p className="mt-2 text-sm text-ink-soft">{backupMessage}</p>}
        </section>

        {error && <p className="text-sm text-rust">{error}</p>}
        {message && (
          <p className="text-sm text-sage-dark">
            {message}{' '}
            <a
              href={shopPath(tenant.slug, ``)}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {t('settingsPage.openStore')}
            </a>
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="rounded bg-ink px-6 py-2.5 text-sm text-paper transition hover:bg-brass disabled:opacity-60"
        >
          {saving ? t('common.saving') : t('settingsPage.saveBtn')}
        </button>
      </form>

      {/* Computer: the live preview sits beside the form. */}
      {showSide && (
        <aside className="sticky top-6 shrink-0">
          <PreviewPane slug={tenant.slug} draft={buildPublicSettings(formValues)} />
        </aside>
      )}
      </div>

      {/* Phone / small screen: a button opens the preview full-screen. */}
      {!wide && previewTab && !previewOpen && (
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          className="fixed bottom-4 end-4 z-40 rounded-full bg-brass px-5 py-3 text-sm font-medium text-on-brass shadow-lg"
        >
          {t('settingsPage.previewShow')}
        </button>
      )}
      {!wide && previewOpen && (
        <div className="fixed inset-0 z-50 overflow-auto bg-paper p-4">
          <PreviewPane
            slug={tenant.slug}
            draft={buildPublicSettings(formValues)}
            onClose={() => setPreviewOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
