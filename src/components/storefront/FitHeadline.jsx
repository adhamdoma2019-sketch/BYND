import { useLayoutEffect, useRef } from 'react';

// Update 79: the banner headline is ONE line at every screen width. It starts at the size the page asks for
// (className) and shrinks, never grows, until the whole line fits the space it has. A line break typed in
// Admin counts as a space. Measured again when the screen changes size, when the text changes and when the
// fonts have loaded.
export default function FitHeadline({ text, className = '' }) {
  const ref = useRef(null);
  const oneLine = String(text || '').replace(/\s*\n+\s*/g, ' ').trim();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      el.style.fontSize = ''; // back to the size of the class
      const room = el.clientWidth;
      const need = el.scrollWidth;
      if (!room || !need || need <= room) return;
      const base = parseFloat(getComputedStyle(el).fontSize) || 16;
      el.style.fontSize = `${Math.max(10, Math.floor(((base * room) / need) * 100) / 100 - 0.5)}px`;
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
    <h1 ref={ref} className={`whitespace-nowrap ${className}`} data-fit-headline>
      {oneLine}
    </h1>
  );
}
