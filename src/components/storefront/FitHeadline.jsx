import { useLayoutEffect, useRef } from 'react';

// Update 79 / 80: the banner headline is ONE line at every screen width. It starts at the size the page asks for
// (className) and shrinks, never grows, until the whole line fits. It is never cut off: if the line cannot fit even
// at the smallest readable size (MIN_PX), it keeps that size and wraps onto a second line instead of running off the
// edge. A line break typed in Admin counts as a space. Measured again when the screen changes size, when the text
// changes and when the fonts have loaded.
export const MIN_PX = 14;

export default function FitHeadline({ text, className = '' }) {
  const ref = useRef(null);
  const oneLine = String(text || '').replace(/\s*\n+\s*/g, ' ').trim();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      el.style.fontSize = ''; // back to the size of the class
      el.style.whiteSpace = ''; // back to one line (the class)
      el.style.overflowWrap = '';
      const room = el.clientWidth;
      const need = el.scrollWidth;
      if (!room || !need || need <= room) return;
      const base = parseFloat(getComputedStyle(el).fontSize) || 16;
      const size = Math.floor(((base * room) / need) * 100) / 100 - 0.5;
      if (size >= MIN_PX) {
        el.style.fontSize = `${size}px`;
      } else {
        // too long even at the smallest readable size: a second line is better than a cut-off headline
        el.style.fontSize = `${Math.min(base, MIN_PX)}px`;
        el.style.whiteSpace = 'normal';
        el.style.overflowWrap = 'anywhere';
      }
    };
    fit();
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(fit);
      ro.observe(el.parentElement || el);
    }
    window.addEventListener('resize', fit);
    if (document.fonts?.ready) document.fonts.ready.then(fit).catch(() => {});
    return () => {
      window.removeEventListener('resize', fit);
      if (ro) ro.disconnect();
    };
  }, [oneLine]);

  return (
    <h1 ref={ref} className={`whitespace-nowrap rtl:text-right ${className}`} dir="auto" data-fit-headline>
      {oneLine}
    </h1>
  );
}
