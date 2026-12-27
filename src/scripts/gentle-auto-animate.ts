import autoAnimate from '@formkit/auto-animate';

const attached = new WeakSet<HTMLElement>();

/**
 * Attaches @formkit/auto-animate with our warm, restrained easing curve.
 * Automatically respects `prefers-reduced-motion` and guards against double attachment.
 */
export function enableGentleAutoAnimate(
  el: HTMLElement | null | undefined,
  duration = 220
): void {
  if (!el || attached.has(el)) return;
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  attached.add(el);
  autoAnimate(el, {
    duration,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  });
}
