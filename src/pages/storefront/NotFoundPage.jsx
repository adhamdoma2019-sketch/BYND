import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../../context/LanguageContext';
import { useStorefront } from '../../context/StorefrontContext';
import { useShopSlug } from '../../hooks/useShopSlug';
import { shopPath } from '../../utils/shopPaths';
import { usePageMeta } from '../../utils/usePageMeta';
import StorefrontHeader from '../../components/storefront/StorefrontHeader';
import StorefrontFooter from '../../components/storefront/StorefrontFooter';
import CartDrawer from '../../components/storefront/CartDrawer';

// Update 71: an address the shop does not have (a mistyped link, an old bookmark) shows a friendly page
// with the shop's header and a way back, and the tab says "Page not found — <shop>".
export default function NotFoundPage() {
  const slug = useShopSlug();
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { tenant } = useStorefront();
  const [cartOpen, setCartOpen] = useState(false);
  const shopName = tenant.name?.[language] || tenant.name?.en || tenant.slug;
  usePageMeta(`${t('storefront.notFoundTitle')} — ${shopName}`, undefined);

  return (
    <div className="min-h-screen" data-not-found>
      <StorefrontHeader tenant={tenant} onCartClick={() => setCartOpen(true)} />
      <main className="mx-auto flex max-w-3xl flex-col items-center px-5 py-20 text-center sm:px-8">
        <h1 className="font-display text-3xl font-bold tracking-tight">{t('storefront.notFoundTitle')}</h1>
        <p className="mt-3 text-ink-soft">{t('storefront.pageNotFound')}</p>
        <Link
          to={shopPath(slug, '')}
          className="mt-6 inline-flex min-h-[44px] items-center rounded bg-ink px-6 text-sm font-semibold text-paper hover:bg-brass hover:text-on-brass"
        >
          {t('storefront.backToShop')}
        </Link>
      </main>
      <StorefrontFooter tenant={tenant} />
      {cartOpen && <CartDrawer onClose={() => setCartOpen(false)} />}
    </div>
  );
}
