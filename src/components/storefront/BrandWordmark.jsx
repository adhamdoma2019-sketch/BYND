import { WORDMARK_PATH, WORDMARK_VIEWBOX } from '../../assets/byndmoveWordmark';

// Update 64: the shop's name in the lettering of its own logo (the owner's file, a single path).
// Only the wordmark is shown: the viewBox is cropped to the wordmark, so the symbol above it in
// the same path stays outside the box. `currentColor` means it follows the heading in light and dark.
// It is inline and sized in `em`, so it grows and shrinks with the text around it and sits on the
// same baseline instead of looking pasted in.
export default function BrandWordmark({ className = '', label = 'BYNDMOVE' }) {
  return (
    <svg
      viewBox={WORDMARK_VIEWBOX}
      role="img"
      aria-label={label}
      focusable="false"
      className={'inline-block w-auto align-baseline ' + className}
      fill="currentColor"
    >
      <path fillRule="evenodd" d={WORDMARK_PATH} />
    </svg>
  );
}
