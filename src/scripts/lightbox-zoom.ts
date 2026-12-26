/**
 * Isolated touch pinch-to-zoom, double-tap zoom, and 1-finger pan controller for #sanctuary-lightbox.
 * Keeps browser visualViewport.scale at 1.0 so closing the lightbox never leaves the page zoomed.
 */
export interface LightboxZoomController {
  reset: () => void;
  setTarget: (nextImgEl: HTMLImageElement | null) => void;
  isZoomed: () => boolean;
  recentlyInteracted: () => boolean;
}

export function createLightboxZoomController(
  stageEl: HTMLElement | null,
  initialImgEl: HTMLImageElement | null = null
): LightboxZoomController {
  if (!stageEl) {
    return {
      reset: () => {},
      setTarget: () => {},
      isZoomed: () => false,
      recentlyInteracted: () => false,
    };
  }

  let imgEl: HTMLImageElement | null = initialImgEl;

  const MIN_SCALE = 1;
  const MAX_SCALE = 4;
  const DOUBLE_TAP_SCALE = 2.4;

  let scale = 1;
  let tx = 0;
  let ty = 0;
  let mode: 'idle' | 'pinch' | 'pan' = 'idle';
  let startDist = 0;
  let startScale = 1;
  let startMidX = 0;
  let startMidY = 0;
  let startX = 0;
  let startY = 0;
  let startTx = 0;
  let startTy = 0;
  let lastTapAt = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  let lastGestureAt = 0;
  let movedDuringTouch = false;

  function initImgStyles(el: HTMLImageElement | null) {
    if (!el) return;
    el.style.touchAction = 'none';
    el.style.transformOrigin = 'center center';
    el.style.willChange = 'transform';
  }

  initImgStyles(imgEl);

  function clamp(val: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, val));
  }

  function clampPan() {
    if (!imgEl || scale <= 1.01) {
      tx = 0;
      ty = 0;
      return;
    }
    const baseW = imgEl.offsetWidth || stageEl!.clientWidth;
    const baseH = imgEl.offsetHeight || stageEl!.clientHeight;
    const maxX = Math.max(0, (baseW * scale - stageEl!.clientWidth) / 2 + 24);
    const maxY = Math.max(0, (baseH * scale - stageEl!.clientHeight) / 2 + 24);
    tx = clamp(tx, -maxX, maxX);
    ty = clamp(ty, -maxY, maxY);
  }

  function applyTransform(animate = false) {
    if (!imgEl) return;
    imgEl.style.transition = animate ? 'transform 180ms ease-out' : 'none';
    if (scale <= 1.01 && Math.abs(tx) < 0.5 && Math.abs(ty) < 0.5) {
      imgEl.style.transform = '';
    } else {
      imgEl.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    }
  }

  function reset() {
    scale = 1;
    tx = 0;
    ty = 0;
    mode = 'idle';
    applyTransform(false);
  }

  function setTarget(nextImgEl: HTMLImageElement | null) {
    if (imgEl === nextImgEl) {
      reset();
      return;
    }
    reset();
    imgEl = nextImgEl;
    initImgStyles(imgEl);
  }

  function getTouchDist(t1: Touch, t2: Touch): number {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }

  stageEl.addEventListener(
    'touchstart',
    (e: TouchEvent) => {
      movedDuringTouch = false;
      if (e.touches.length === 2) {
        e.preventDefault();
        mode = 'pinch';
        const [t1, t2] = [e.touches[0], e.touches[1]];
        startDist = Math.max(10, getTouchDist(t1, t2));
        startScale = scale;
        startMidX = (t1.clientX + t2.clientX) / 2;
        startMidY = (t1.clientY + t2.clientY) / 2;
        startTx = tx;
        startTy = ty;
        lastGestureAt = Date.now();
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0];
        if (scale > 1.02) {
          mode = 'pan';
          startX = t.clientX;
          startY = t.clientY;
          startTx = tx;
          startTy = ty;
        } else {
          mode = 'idle';
        }
      }
    },
    { passive: false }
  );

  stageEl.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (mode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        movedDuringTouch = true;
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = getTouchDist(t1, t2);
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        scale = clamp(startScale * (dist / startDist), MIN_SCALE, MAX_SCALE);
        tx = startTx + (midX - startMidX);
        ty = startTy + (midY - startMidY);
        clampPan();
        applyTransform(false);
        lastGestureAt = Date.now();
        return;
      }

      if (mode === 'pan' && e.touches.length === 1 && scale > 1.02) {
        e.preventDefault();
        movedDuringTouch = true;
        const t = e.touches[0];
        tx = startTx + (t.clientX - startX);
        ty = startTy + (t.clientY - startY);
        clampPan();
        applyTransform(false);
        lastGestureAt = Date.now();
      }
    },
    { passive: false }
  );

  stageEl.addEventListener(
    'touchend',
    (e: TouchEvent) => {
      if (mode === 'pinch' && e.touches.length === 1) {
        // Transition smoothly from 2-finger pinch to 1-finger pan
        const t = e.touches[0];
        mode = scale > 1.02 ? 'pan' : 'idle';
        startX = t.clientX;
        startY = t.clientY;
        startTx = tx;
        startTy = ty;
        lastGestureAt = Date.now();
        return;
      }

      if (e.touches.length === 0) {
        if (mode === 'pinch' || movedDuringTouch) {
          lastGestureAt = Date.now();
          if (scale < 1.06) {
            scale = 1;
            tx = 0;
            ty = 0;
            applyTransform(true);
          } else {
            clampPan();
            applyTransform(true);
          }
          mode = 'idle';
          return;
        }

        // Detect double-tap on the image itself to toggle zoom
        if (imgEl && e.target === imgEl && e.changedTouches.length === 1) {
          const t = e.changedTouches[0];
          const now = Date.now();
          const nearPrev = Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY) < 32;
          if (now - lastTapAt < 280 && nearPrev) {
            lastTapAt = 0;
            lastGestureAt = now;
            if (scale > 1.05) {
              scale = 1;
              tx = 0;
              ty = 0;
            } else {
              const rect = imgEl.getBoundingClientRect();
              const cx = rect.left + rect.width / 2;
              const cy = rect.top + rect.height / 2;
              scale = DOUBLE_TAP_SCALE;
              tx = (cx - t.clientX) * (scale - 1);
              ty = (cy - t.clientY) * (scale - 1);
              clampPan();
            }
            applyTransform(true);
          } else {
            lastTapAt = now;
            lastTapX = t.clientX;
            lastTapY = t.clientY;
          }
        }
        mode = 'idle';
      }
    },
    { passive: true }
  );

  stageEl.addEventListener('touchcancel', () => {
    mode = 'idle';
    if (scale < 1.06) reset();
  });

  return {
    reset,
    setTarget,
    isZoomed: () => scale > 1.05,
    recentlyInteracted: () => Date.now() - lastGestureAt < 320,
  };
}
