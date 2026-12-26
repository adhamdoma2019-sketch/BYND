import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../../context/LanguageContext';
import { useStorefront } from '../../context/StorefrontContext';
import StorefrontHeader from '../../components/storefront/StorefrontHeader';
import StorefrontFooter from '../../components/storefront/StorefrontFooter';
import CartDrawer from '../../components/storefront/CartDrawer';
import { usePageMeta } from '../../utils/usePageMeta';
import NotFoundPage from './NotFoundPage';
import { policyBody } from '../../utils/storefront';
import { shopPath } from '../../utils/shopPaths';
import { useShopSlug } from '../../hooks/useShopSlug';

// A text page the shop wrote itself (privacy, returns, shipping, terms).
// The text is shown as plain text (never as HTML), so nothing in it can run as code.
export default function PolicyPage() {
  const { pageId } = useParams();
  const slug = useShopSlug();
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { tenant } = useStorefront();
  const [cartOpen, setCartOpen] = useState(false);

  const body = policyBody(tenant, pageId, language);
  const title = body ? t(`policies.${pageId}`) : '';
  const shopName = tenant.name?.[language] || tenant.name?.en || tenant.slug;
  usePageMeta(title ? `${title} — ${shopName}` : undefined, undefined);

  // an unknown or unwritten text page is the same "Page not found" page as any other unknown address
  if (!body) return <NotFoundPage />;

  return (
    <div className="min-h-screen">
      <StorefrontHeader tenant={tenant} onCartClick={() => setCartOpen(true)} />

      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        <Link to={shopPath(slug, ``)} className="inline-flex min-h-[44px] items-center text-sm text-brass-dark hover:underline">
          {t('storefront.backToShop')}
        </Link>

        <div className="max-w-3xl">
          <h1 className="font-display mt-6 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          <div className="mt-6 whitespace-pre-line leading-relaxed text-ink-soft">{body}</div>
        </div>
      </main>

      <StorefrontFooter tenant={tenant} />
      {cartOpen && <CartDrawer onClose={() => setCartOpen(false)} />}
    </div>
  );
}
