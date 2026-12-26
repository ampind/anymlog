const closeTimers = new WeakMap<HTMLElement, number>();

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Opens an overlay/drawer/collapsible panel with a race-free CSS `.is-open` transition.
 */
export function openAnimatedOverlay(el: HTMLElement | null): void {
  if (!el) return;
  const pending = closeTimers.get(el);
  if (pending !== undefined) {
    window.clearTimeout(pending);
    closeTimers.delete(el);
  }
  el.hidden = false;
  if (prefersReducedMotion()) {
    el.classList.add('is-open');
    return;
  }
  // Force initial closed-state paint so the CSS transition always triggers smoothly
  void el.offsetWidth;
  requestAnimationFrame(() => {
    if (!el.hidden) el.classList.add('is-open');
  });
}

/**
 * Closes an overlay/drawer/collapsible panel with a smooth exit transition before setting `hidden = true`.
 */
export function closeAnimatedOverlay(
  el: HTMLElement | null,
  durationMs = 200,
  onAfterClose?: () => void
): void {
  if (!el) return;
  const pending = closeTimers.get(el);
  if (pending !== undefined) {
    window.clearTimeout(pending);
    closeTimers.delete(el);
  }
  if (el.hidden) {
    el.classList.remove('is-open');
    onAfterClose?.();
    return;
  }
  el.classList.remove('is-open');
  if (prefersReducedMotion() || durationMs <= 0) {
    el.hidden = true;
    onAfterClose?.();
    return;
  }
  const timer = window.setTimeout(() => {
    closeTimers.delete(el);
    if (!el.classList.contains('is-open')) {
      el.hidden = true;
      onAfterClose?.();
    }
  }, durationMs);
  closeTimers.set(el, timer);
}
