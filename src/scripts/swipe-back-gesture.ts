export interface SwipeBackOptions {
  /** Container element that listens to touch events and translates smoothly on swipe */
  target: HTMLElement | null;
  /** Optional guard returning false when swipe should be ignored (e.g. modal/lightbox open) */
  canStart?: (ev: TouchEvent) => boolean;
  /** Triggered when right-swipe exceeds distance or velocity threshold */
  onBack: () => void;
  /** Keep left edge (px) clear for native OS edge-swipe back (default 24px) */
  osEdgeGuardPx?: number;
}

const LOCK_DX = 14;
const ANGLE_RATIO = 1.6;
const DISMISS_DX = 88;
const FLICK_MIN_DX = 48;
const FLICK_VELOCITY = 0.45; // px/ms

function isInsideHorizontalScroller(node: EventTarget | null, boundary: HTMLElement): boolean {
  let el = node instanceof HTMLElement ? node : null;
  while (el && el !== boundary) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'PRE' || tag === 'CODE' || tag === 'TABLE') {
      if (el.scrollWidth > el.clientWidth + 4 || tag === 'INPUT' || tag === 'TEXTAREA') {
        return true;
      }
    }
    if (el.scrollWidth > el.clientWidth + 4) {
      const ov = window.getComputedStyle(el).overflowX;
      if (ov === 'auto' || ov === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

function ensureBackPill(): HTMLDivElement {
  let pill = document.getElementById('app-swipe-back-pill') as HTMLDivElement | null;
  if (pill) return pill;
  pill = document.createElement('div');
  pill.id = 'app-swipe-back-pill';
  pill.setAttribute('aria-hidden', 'true');
  pill.style.cssText = [
    'position:fixed',
    'left:10px',
    'top:50%',
    'z-index:95',
    'width:36px',
    'height:36px',
    'border-radius:9999px',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'background:rgba(22,56,40,0.9)',
    'color:#FAF9F6',
    'box-shadow:0 6px 18px rgba(22,56,40,0.25)',
    'pointer-events:none',
    'opacity:0',
    'transform:translate3d(-24px,-50%,0) scale(0.85)',
    'will-change:transform,opacity',
  ].join(';');
  pill.innerHTML =
    '<span class="material-symbols-outlined" style="font-size:18px;line-height:1">arrow_back_ios_new</span>';
  document.body.appendChild(pill);
  return pill;
}

/**
 * Mobile swipe-right-to-go-back gesture controller (< 1024px only).
 * Leaves the leftmost 24px untouched for iOS/Android native edge-swipe,
 * yields to horizontal scrollers/code blocks/lightboxes, and uses
 * velocity + distance dual thresholds with a gentle tactile edge pill.
 */
export function attachSwipeRightBack(opts: SwipeBackOptions): () => void {
  const { target, canStart, onBack, osEdgeGuardPx = 24 } = opts;
  if (!target) return () => {};

  const reduceMotion = () =>
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  let tracking = false;
  let locked = false;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let dx = 0;
  let pill: HTMLDivElement | null = null;

  const resetVisuals = (animate: boolean) => {
    target.style.transition = animate
      ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'
      : '';
    target.style.transform = animate ? 'translate3d(0, 0, 0)' : '';
    if (pill) {
      pill.style.transition = animate
        ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out'
        : '';
      pill.style.opacity = '0';
      pill.style.transform = 'translate3d(-24px, -50%, 0) scale(0.85)';
    }
    if (animate) {
      window.setTimeout(() => {
        target.style.transition = '';
        target.style.transform = '';
      }, 250);
    }
  };

  const onTouchStart = (e: TouchEvent) => {
    if (window.innerWidth >= 1024 || e.touches.length !== 1) return;
    if (canStart && !canStart(e)) return;
    const t = e.touches[0];
    // Preserve native OS edge-swipe back gesture on the leftmost 24px
    if (t.clientX < osEdgeGuardPx) return;
    if (isInsideHorizontalScroller(e.target, target)) return;

    tracking = true;
    locked = false;
    startX = t.clientX;
    startY = t.clientY;
    startTime = performance.now();
    dx = 0;
  };

  const onTouchMove = (e: TouchEvent) => {
    if (!tracking || e.touches.length !== 1) return;
    const t = e.touches[0];
    const curDx = t.clientX - startX;
    const curDy = t.clientY - startY;

    if (!locked) {
      if (Math.abs(curDy) > 10 && Math.abs(curDy) * ANGLE_RATIO >= Math.abs(curDx)) {
        // Vertical scroll intent: abort swipe-back immediately
        tracking = false;
        return;
      }
      if (curDx > LOCK_DX && curDx > Math.abs(curDy) * ANGLE_RATIO) {
        locked = true;
        target.style.transition = 'none';
        pill = ensureBackPill();
        pill.style.transition = 'none';
      } else if (curDx < -10) {
        tracking = false;
        return;
      } else {
        return;
      }
    }

    dx = Math.max(0, curDx);
    e.preventDefault();

    const progress = Math.min(1, dx / DISMISS_DX);
    if (!reduceMotion()) {
      const shift = Math.min(120, dx * 0.42);
      target.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0)`;
    }
    if (pill) {
      const pillX = -20 + progress * 24;
      const scale = 0.85 + progress * 0.15;
      pill.style.opacity = String(Math.min(1, progress * 1.15).toFixed(2));
      pill.style.transform = `translate3d(${pillX.toFixed(1)}px, -50%, 0) scale(${scale.toFixed(3)})`;
    }
  };

  const onTouchEnd = () => {
    if (!tracking) return;
    tracking = false;
    if (!locked) return;
    locked = false;

    const elapsed = Math.max(1, performance.now() - startTime);
    const velocity = dx / elapsed;
    const shouldGoBack = dx >= DISMISS_DX || (dx >= FLICK_MIN_DX && velocity >= FLICK_VELOCITY);

    if (shouldGoBack) {
      if (pill) {
        pill.style.transition = 'opacity 140ms ease-out';
        pill.style.opacity = '0';
      }
      if (!reduceMotion()) {
        target.style.transition = 'transform 180ms cubic-bezier(0.4, 0, 1, 1)';
        target.style.transform = `translate3d(${Math.round(window.innerWidth * 0.35)}px, 0, 0)`;
        window.setTimeout(() => {
          onBack();
          window.setTimeout(() => resetVisuals(false), 360);
        }, 140);
      } else {
        resetVisuals(false);
        onBack();
      }
    } else {
      resetVisuals(true);
    }
  };

  target.addEventListener('touchstart', onTouchStart, { passive: true });
  target.addEventListener('touchmove', onTouchMove, { passive: false });
  target.addEventListener('touchend', onTouchEnd, { passive: true });
  target.addEventListener('touchcancel', onTouchEnd, { passive: true });

  return () => {
    target.removeEventListener('touchstart', onTouchStart);
    target.removeEventListener('touchmove', onTouchMove);
    target.removeEventListener('touchend', onTouchEnd);
    target.removeEventListener('touchcancel', onTouchEnd);
    resetVisuals(false);
  };
}
