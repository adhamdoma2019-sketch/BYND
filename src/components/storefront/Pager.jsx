import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { pagerItems } from '../../utils/productList';

// Update 82: "Previous  1 2 3  Next" under the products. Every number is a real link to ?page=n (page 1 = no ?page), so the
// browser's back button, a bookmark and "open in a new tab" all work. Nothing is drawn when there is only one page.
export default function Pager({ page, pages }) {
  const { t } = useTranslation();
  if (!(pages > 1)) return null;
  const to = (n) => ({ search: n <= 1 ? '' : `?page=${n}` });
  const base = 'inline-flex h-11 min-w-[44px] items-center justify-center rounded border px-3 text-sm transition ';
  const chevron = (flip) => (
    <svg viewBox="0 0 24 24" className={'h-4 w-4 ' + (flip ? 'rotate-180 rtl:rotate-0' : 'rtl:rotate-180')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
  return (
    <nav className="mt-10 flex flex-wrap items-center justify-center gap-2" aria-label={t('pager.label')} data-pager>
      {page > 1 ? (
        <Link to={to(page - 1)} rel="prev" className={base + 'gap-1 border-ink/20 text-ink hover:border-brass'} data-pager-prev>
          {chevron(true)}
          {t('pager.prev')}
        </Link>
      ) : (
        <span className={base + 'gap-1 border-ink/10 text-ink-faint'} aria-disabled="true" data-pager-prev>
          {chevron(true)}
          {t('pager.prev')}
        </span>
      )}
      {pagerItems(page, pages).map((item, i) =>
        item === 'gap' ? (
          <span key={`gap${i}`} className="px-1 text-ink-faint" aria-hidden="true">
            …
          </span>
        ) : (
          <Link
            key={item}
            to={to(item)}
            aria-label={t('pager.page', { n: item })}
            aria-current={item === page ? 'page' : undefined}
            className={base + (item === page ? 'border-brass bg-brass/15 font-semibold text-ink' : 'border-ink/20 text-ink-soft hover:border-brass hover:text-ink')}
          >
            {item}
          </Link>
        )
      )}
      {page < pages ? (
        <Link to={to(page + 1)} rel="next" className={base + 'gap-1 border-ink/20 text-ink hover:border-brass'} data-pager-next>
          {t('pager.next')}
          {chevron(false)}
        </Link>
      ) : (
        <span className={base + 'gap-1 border-ink/10 text-ink-faint'} aria-disabled="true" data-pager-next>
          {t('pager.next')}
          {chevron(false)}
        </span>
      )}
    </nav>
  );
}
