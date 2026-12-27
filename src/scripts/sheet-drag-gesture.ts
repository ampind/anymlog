export interface SheetDragOptions {
  /** The sliding bottom sheet panel element */
  panel: HTMLElement | null;
  /** Optional backdrop overlay whose opacity tracks drag progress */
  backdrop?: HTMLElement | null;
  /** Always-draggable header/grabber region */
  handle?: HTMLElement | null;
  /** Optional inner scrollable element; drag only engages when scrollTop <= 1 */
  scrollEl?: HTMLElement | null;
  /** Optional media query guard (defaults to mobile `< 1024px` only) */
  mobileOnly?: boolean;
  /** Callback invoked when drag exceeds distance or velocity threshold */
  onDismiss: () => void;
}

const CLOSE_RATIO = 0.28;
const VELOCITY_THRESHOLD = 0.55; // px/ms
const MIN_DISMISS_PX = 64;

/**
 * Native iOS/Vaul-style drag-to-dismiss controller for mobile bottom sheets.
 * - 1:1 finger tracking with zero transition lag while dragging
 * - Non-linear rubber-band resistance when pulling past the top edge
 * - Velocity + distance dual threshold on release
 * - Respects inner scrollable content (only takes over when scrollTop <= 1)
 */
export function attachSheetDragGesture(opts: SheetDragOptions): () => void {
  const { panel, backdrop, handle, scrollEl, mobileOnly = true, onDismiss } = opts;
  if (!panel) return () => {};

  const isMobileViewport = () => !mobileOnly || window.innerWidth < 1024;
  let dragging = false;
  let startY = 0;
  let startTime = 0;
  let currentY = 0;
  let fromHandle = false;

  const resetStyles = () => {
    panel.style.transition = '';
    panel.style.transform = '';
    if (backdrop) {
      backdrop.style.transition = '';
      backdrop.style.opacity = '';
    }
  };

  const onTouchStart = (e: TouchEvent) => {
    if (!isMobileViewport() || e.touches.length !== 1) return;
    const target = e.target as Node | null;
    fromHandle = Boolean(handle && target && handle.contains(target));
    if (!fromHandle) {
      // Only allow dragging from body when inner scroll container is at the very top
      if (scrollEl && scrollEl.scrollTop > 1) return;
    }
    dragging = true;
    startY = e.touches[0].clientY;
    startTime = performance.now();
    currentY = 0;
    panel.style.transition = 'none';
    if (backdrop) backdrop.style.transition = 'none';
  };

  const onTouchMove = (e: TouchEvent) => {
    if (!dragging || e.touches.length !== 1) return;
    const rawDy = e.touches[0].clientY - startY;

    // If user is scrolling down inside the content area (swiping finger up), yield immediately
    if (!fromHandle && rawDy < 0 && scrollEl && scrollEl.scrollHeight > scrollEl.clientHeight + 2) {
      dragging = false;
      resetStyles();
      return;
    }

    if (rawDy < 0) {
      // Non-linear upward rubber-band damping
      currentY = -Math.pow(Math.abs(rawDy), 0.68);
    } else {
      currentY = rawDy;
    }

    if (rawDy > 4 || fromHandle) {
      e.preventDefault();
    }

    panel.style.transform = `translate3d(0, ${currentY.toFixed(1)}px, 0)`;
    if (backdrop && currentY >= 0) {
      const h = Math.max(240, panel.getBoundingClientRect().height || 360);
      const progress = Math.min(1, currentY / h);
      backdrop.style.opacity = String(Math.max(0.08, 1 - progress * 0.85));
    }
  };

  const onTouchEnd = () => {
    if (!dragging) return;
    dragging = false;

    const elapsed = Math.max(1, performance.now() - startTime);
    const velocity = currentY / elapsed;
    const h = Math.max(240, panel.getBoundingClientRect().height || 360);
    const shouldDismiss =
      currentY >= MIN_DISMISS_PX && (currentY > h * CLOSE_RATIO || velocity > VELOCITY_THRESHOLD);

    if (shouldDismiss) {
      panel.style.transition = 'transform 220ms cubic-bezier(0.4, 0, 1, 1)';
      panel.style.transform = `translate3d(0, ${Math.ceil(h + 40)}px, 0)`;
      if (backdrop) {
        backdrop.style.transition = 'opacity 200ms cubic-bezier(0.4, 0, 1, 1)';
        backdrop.style.opacity = '0';
      }
      window.setTimeout(() => {
        onDismiss();
        resetStyles();
      }, 210);
    } else {
      panel.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
      panel.style.transform = 'translate3d(0, 0, 0)';
      if (backdrop) {
        backdrop.style.transition = 'opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)';
        backdrop.style.opacity = '';
      }
      window.setTimeout(resetStyles, 270);
    }
  };

  panel.addEventListener('touchstart', onTouchStart, { passive: true });
  panel.addEventListener('touchmove', onTouchMove, { passive: false });
  panel.addEventListener('touchend', onTouchEnd, { passive: true });
  panel.addEventListener('touchcancel', onTouchEnd, { passive: true });

  return () => {
    panel.removeEventListener('touchstart', onTouchStart);
    panel.removeEventListener('touchmove', onTouchMove);
    panel.removeEventListener('touchend', onTouchEnd);
    panel.removeEventListener('touchcancel', onTouchEnd);
    resetStyles();
  };
}
