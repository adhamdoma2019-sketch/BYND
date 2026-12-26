import { Link, useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../../context/LanguageContext';
import { formatPrice } from '../../utils/format';
import FadeImage from './FadeImage';
import { optimizedImage, imageSrcSet, CARD_WIDTHS } from '../../utils/images';
import { hasOptions } from '../../utils/productOptions';
import { productStatus, isBuyable, cardPriceNote, cardPrice } from '../../utils/storefront';
import { shopPath } from '../../utils/shopPaths';
import { useShopSlug } from '../../hooks/useShopSlug';

export default function ProductCard({ product, onAddToCart }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const slug = useShopSlug();
  const navigate = useNavigate();

  const name = product.name?.[language] || product.name?.en;
  const status = productStatus(product); // comingSoon / preorder / madeToOrder / soldOut / inStock
  const buyable = isBuyable(status);
  const note = cardPriceNote(product);
  const shown = cardPrice(product);
  const productUrl = shopPath(slug, `/product/${product.id}`);

  return (
    <div className="group flex flex-col overflow-hidden rounded-md border border-ink/10 bg-white p-3 transition hover:border-brass/60">
      <Link to={productUrl} className="relative block overflow-hidden rounded bg-paper-dim">
        {product.imageUrl ? (
          <FadeImage
            src={optimizedImage(product.imageUrl, 700)}
            srcSet={imageSrcSet(product.imageUrl, CARD_WIDTHS)}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            alt={name}
            loading="lazy"
            decoding="async"
            className="mb-3 aspect-square w-full rounded object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="mb-3 flex aspect-square w-full items-center justify-center rounded bg-paper-dim text-sm text-ink-faint">
            {name}
          </div>
        )}
        {['preorder', 'madeToOrder', 'comingSoon'].includes(status) && (
          <span className="absolute start-2 top-2 rounded border border-ink/15 bg-paper px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-soft">
            {t(`storefront.${status}`)}
          </span>
        )}
      </Link>

      <h3 className="font-display px-1 text-lg font-semibold">
        <Link to={productUrl} className="inline-flex min-h-[44px] items-center hover:text-brass-dark">
          {name}
        </Link>
      </h3>
      <p className="mt-1 px-1 text-ink-soft" data-card-price>
        {shown.from
          ? t('storefront.priceFrom', { price: formatPrice(shown.amount, language) })
          : formatPrice(shown.amount, language)}
      </p>
      {/* Update 64: the offer line keeps its height even on products without an offer, so the
          buttons of all cards sit on one level. */}
      <p className="mt-0.5 min-h-[1.25rem] px-1 text-sm font-medium text-brass-dark" data-card-offer>
        {note
          ? note.kind === 'package'
            ? t('storefront.cardPackage', { n: note.qty, price: formatPrice(note.price, language) })
            : t('storefront.cardTier', { n: note.qty, price: formatPrice(note.price, language) })
          : null}
      </p>

      <button
        // Products with options (color, extension...) are configured on their own page.
        onClick={() => (hasOptions(product) ? navigate(productUrl) : onAddToCart(product))}
        disabled={!buyable}
        className="mt-auto min-h-[44px] rounded bg-ink py-2.5 text-sm font-semibold uppercase tracking-wider text-paper transition hover:bg-brass hover:text-on-brass disabled:cursor-not-allowed disabled:bg-paper-dim disabled:text-ink-faint"
      >
        {status === 'comingSoon'
          ? t('storefront.comingSoon')
          : status === 'soldOut'
            ? t('storefront.outOfStock')
            : hasOptions(product)
              ? t('storefront.selectOptions')
              : status === 'preorder'
                ? t('storefront.preorderNow')
                : status === 'madeToOrder'
                  ? t('storefront.madeToOrderNow')
                  : t('storefront.addToCart')}
      </button>
    </div>
  );
}
