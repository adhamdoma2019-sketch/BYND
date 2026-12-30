import { Link } from 'react-router-dom';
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

  const name = product.name?.[language] || product.name?.en;
  const status = productStatus(product); // comingSoon / preorder / madeToOrder / soldOut / inStock
  const buyable = isBuyable(status);
  const note = cardPriceNote(product);
  const shown = cardPrice(product);
  const productUrl = shopPath(slug, `/product/${product.id}`);

  // Update 82: the whole card opens the product. The product NAME is the one real link (it names the card for keyboards
  // and screen readers) and a stretched ::after covers the whole card, so a click anywhere opens the product. The big
  // button at the bottom looks exactly as before: for a product with options / not buyable it is a plain element (the
  // card link does the work); only the quick "Add to cart" stays a real button, lifted above the stretched link.
  const needsPage = hasOptions(product) || !buyable;
  const buttonLabel =
    status === 'comingSoon'
      ? t('storefront.comingSoon')
      : status === 'soldOut'
        ? t('storefront.outOfStock')
        : hasOptions(product)
          ? t('storefront.selectOptions')
          : status === 'preorder'
            ? t('storefront.preorderNow')
            : status === 'madeToOrder'
              ? t('storefront.madeToOrderNow')
              : t('storefront.addToCart');
  const buttonLook =
    'mt-auto flex min-h-[44px] items-center justify-center rounded bg-ink py-2.5 text-sm font-semibold uppercase tracking-wider text-paper transition';

  return (
    <div className="product-card group relative flex flex-col overflow-hidden rounded-md border border-ink/10 bg-white p-3 [&:has(a:focus-visible)]:border-brass">
      <div className="relative block overflow-hidden rounded bg-paper-dim" aria-hidden="true">
        {product.imageUrl ? (
          <FadeImage
            src={optimizedImage(product.imageUrl, 700)}
            srcSet={imageSrcSet(product.imageUrl, CARD_WIDTHS)}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            alt={name}
            loading="lazy"
            decoding="async"
            className="card-img mb-3 aspect-square w-full rounded object-cover"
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
      </div>

      <h3 className="font-display px-1 text-lg font-semibold">
        <Link
          to={productUrl}
          className="inline-flex min-h-[44px] items-center after:absolute after:inset-0 after:z-0 after:content-[''] group-hover:text-brass-dark"
          data-card-link
        >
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

      {needsPage ? (
        <span
          aria-hidden="true"
          className={
            buttonLook +
            (buyable ? ' group-hover:bg-brass group-hover:text-on-brass' : ' cursor-not-allowed bg-paper-dim text-ink-faint')
          }
          data-card-button
        >
          {buttonLabel}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onAddToCart(product)}
          className={buttonLook + ' relative z-10 hover:bg-brass hover:text-on-brass'}
          data-card-button
        >
          {buttonLabel}
        </button>
      )}
    </div>
  );
}
