import { createLightboxZoomController } from './lightbox-zoom';
import { closeAnimatedOverlay, openAnimatedOverlay } from './overlay-transition';

export interface LightboxImageItem {
  src: string;
  alt: string;
}

export interface LightboxController {
  open: (items: LightboxImageItem[], startIdx: number) => void;
  close: () => void;
  goTo: (nextIdx: number, animate?: boolean) => void;
}

const SLIDE_TRANSITION = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Interactive multi-image lightbox with real-time touch-follow horizontal swipe,
 * smooth spring-like slide transitions, edge rubber-banding, and pinch/double-tap zoom.
 */
export function initSanctuaryLightbox(): LightboxController {
  const lightbox = document.getElementById('sanctuary-lightbox');
  const lbStage = document.getElementById('lightbox-stage');
  const lbViewport = document.getElementById('lightbox-viewport');
  const lbTrack = document.getElementById('lightbox-track');
  const lbCounter = document.getElementById('lightbox-counter');
  const lbCaption = document.getElementById('lightbox-caption');
  const lbPrev = document.getElementById('btn-lightbox-prev') as HTMLElement | null;
  const lbNext = document.getElementById('btn-lightbox-next') as HTMLElement | null;
  const lbClose = document.getElementById('btn-lightbox-close');

  if (!lightbox || !lbStage || !lbViewport || !lbTrack) {
    return { open: () => {}, close: () => {}, goTo: () => {} };
  }

  const lightboxZoom = createLightboxZoomController(lbStage, null);

  let currentGallery: LightboxImageItem[] = [];
  let slideImgs: HTMLImageElement[] = [];
  let currentIdx = 0;
  let previousBodyOverflow = '';

  // Horizontal swipe gesture state
  let swipeActive = false;
  let swipeLocked: 'none' | 'horizontal' | 'vertical' = 'none';
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let currentDx = 0;
  let lastSwipeAt = 0;

  function applyTrackOffset(dx: number, animate: boolean) {
    lbTrack!.style.transition = animate ? SLIDE_TRANSITION : 'none';
    if (Math.abs(dx) < 0.5) {
      lbTrack!.style.transform = `translate3d(${-currentIdx * 100}%, 0, 0)`;
    } else {
      lbTrack!.style.transform = `translate3d(calc(${-currentIdx * 100}% + ${dx.toFixed(1)}px), 0, 0)`;
    }
  }

  function positionDesktopArrows() {
    if (!lbPrev || !lbNext) return;
    if (window.innerWidth < 640 || lightbox!.hidden) {
      lbPrev.style.left = '';
      lbNext.style.right = '';
      return;
    }
    const activeImg = slideImgs[currentIdx];
    const stageW = lbStage!.clientWidth;
    const imgW = activeImg?.offsetWidth || 0;
    if (!stageW || !imgW) {
      lbPrev.style.left = '';
      lbNext.style.right = '';
      return;
    }
    const gap = 24;
    const btnW = 40;
    const edgeOffset = Math.max(16, Math.round((stageW - imgW) / 2) - gap - btnW);
    lbPrev.style.left = `${edgeOffset}px`;
    lbNext.style.right = `${edgeOffset}px`;
  }

  function syncSlideMeta() {
    const item = currentGallery[currentIdx];
    if (!item) return;
    if (lbCounter) lbCounter.textContent = `${currentIdx + 1} / ${currentGallery.length}`;
    if (lbCaption) lbCaption.textContent = item.alt || '';
    if (lbPrev) lbPrev.hidden = currentGallery.length <= 1;
    if (lbNext) lbNext.hidden = currentGallery.length <= 1;
    lightboxZoom.setTarget(slideImgs[currentIdx] || null);
    requestAnimationFrame(positionDesktopArrows);
  }

  function goTo(nextIdx: number, animate = true) {
    if (currentGallery.length === 0) return;
    const clamped = Math.max(0, Math.min(currentGallery.length - 1, nextIdx));
    const changed = clamped !== currentIdx;
    currentIdx = clamped;
    if (changed) {
      lightboxZoom.reset();
    }
    applyTrackOffset(0, animate);
    syncSlideMeta();
  }

  function stepWrap(delta: number) {
    if (currentGallery.length <= 1) return;
    const nextIdx = (currentIdx + delta + currentGallery.length) % currentGallery.length;
    goTo(nextIdx, true);
  }

  function buildSlides(items: LightboxImageItem[]) {
    lbTrack!.replaceChildren();
    slideImgs = items.map((item) => {
      const slide = document.createElement('div');
      slide.className =
        'lightbox-slide relative w-full h-full shrink-0 flex items-center justify-center px-3 sm:px-16';

      const loader = document.createElement('div');
      loader.className =
        'absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity duration-200';
      loader.setAttribute('aria-hidden', 'true');
      loader.innerHTML =
        '<span class="w-7 h-7 rounded-full border-2 border-surface/25 border-t-surface animate-spin"></span>';

      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.alt || '';
      img.draggable = false;
      img.className =
        'max-w-full max-h-[80vh] w-auto h-auto object-contain rounded-sm shadow-2xl select-none transition-opacity duration-200';

      const reveal = () => {
        img.style.opacity = '1';
        loader.style.opacity = '0';
        window.setTimeout(() => loader.remove(), 220);
        if (slideImgs[currentIdx] === img) positionDesktopArrows();
      };

      if (img.complete && img.naturalWidth > 0) {
        loader.remove();
      } else {
        img.style.opacity = '0';
        img.addEventListener('load', reveal, { once: true });
        img.addEventListener('error', reveal, { once: true });
        slide.appendChild(loader);
      }

      slide.appendChild(img);
      lbTrack!.appendChild(slide);
      return img;
    });
  }

  function open(items: LightboxImageItem[], startIdx: number) {
    if (items.length === 0) return;
    currentGallery = items;
    currentIdx = Math.max(0, Math.min(items.length - 1, startIdx));
    buildSlides(items);
    applyTrackOffset(0, false);
    syncSlideMeta();
    previousBodyOverflow = document.body.style.overflow;
    openAnimatedOverlay(lightbox);
    document.body.style.overflow = 'hidden';
  }

  function close() {
    if (lightbox!.hidden && !lightbox!.classList.contains('is-open')) return;
    lightboxZoom.setTarget(null);
    document.body.style.overflow = previousBodyOverflow;
    closeAnimatedOverlay(lightbox, 190, () => {
      if (lbPrev) lbPrev.style.left = '';
      if (lbNext) lbNext.style.right = '';
      lbTrack!.replaceChildren();
      slideImgs = [];
      currentGallery = [];
    });
  }

  window.addEventListener('resize', positionDesktopArrows);

  // Trigger listener for all gallery images & prose figures
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const triggerImg = target.closest<HTMLElement>(
      '[data-lightbox-src], .prose-sanctuary figure img'
    );
    if (!triggerImg) return;

    e.preventDefault();
    const card = triggerImg.closest<HTMLElement>('[data-full-gallery], .post-card-root, article');
    if (card && triggerImg.hasAttribute('data-lightbox-src')) {
      const galleryJson = card.dataset.fullGallery;
      if (galleryJson) {
        try {
          const list = JSON.parse(galleryJson) as LightboxImageItem[];
          if (list.length > 0) {
            const idx = Number(triggerImg.dataset.lightboxIndex || 0);
            open(list, idx);
            return;
          }
        } catch {
          // Fallback to single image below
        }
      }
    }
    const src =
      triggerImg.dataset.lightboxSrc ||
      (triggerImg as HTMLImageElement).getAttribute('src') ||
      '';
    const alt =
      triggerImg.dataset.lightboxAlt ||
      (triggerImg as HTMLImageElement).getAttribute('alt') ||
      '';
    if (src) open([{ src, alt }], 0);
  });

  lbClose?.addEventListener('click', close);
  lbPrev?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepWrap(-1);
  });
  lbNext?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepWrap(1);
  });

  lightbox.addEventListener('click', (e) => {
    if (lightboxZoom.recentlyInteracted() || Date.now() - lastSwipeAt < 320) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target === lightbox ||
      target === lbStage ||
      target === lbViewport ||
      target === lbTrack ||
      target.classList.contains('lightbox-slide')
    ) {
      close();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (lightbox.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') stepWrap(-1);
    if (e.key === 'ArrowRight') stepWrap(1);
  });

  // Real-time touch-follow horizontal swipe
  lbStage.addEventListener(
    'touchstart',
    (e: TouchEvent) => {
      if (currentGallery.length <= 1 || e.touches.length !== 1 || lightboxZoom.isZoomed()) {
        swipeActive = false;
        swipeLocked = 'none';
        return;
      }
      const t = e.touches[0];
      swipeActive = true;
      swipeLocked = 'none';
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      currentDx = 0;
      lbTrack.style.transition = 'none';
    },
    { passive: true }
  );

  lbStage.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (!swipeActive) return;
      if (e.touches.length !== 1 || lightboxZoom.isZoomed()) {
        swipeActive = false;
        swipeLocked = 'none';
        applyTrackOffset(0, true);
        return;
      }
      const t = e.touches[0];
      const rawDx = t.clientX - startX;
      const rawDy = t.clientY - startY;

      if (swipeLocked === 'none') {
        if (Math.abs(rawDx) > 8 && Math.abs(rawDx) > Math.abs(rawDy)) {
          swipeLocked = 'horizontal';
        } else if (Math.abs(rawDy) > 10 && Math.abs(rawDy) > Math.abs(rawDx)) {
          swipeLocked = 'vertical';
          swipeActive = false;
          return;
        } else {
          return;
        }
      }

      if (swipeLocked === 'horizontal') {
        e.preventDefault();
        // Rubber-band resistance at first & last slides
        const atFirst = currentIdx === 0 && rawDx > 0;
        const atLast = currentIdx === currentGallery.length - 1 && rawDx < 0;
        currentDx = atFirst || atLast ? rawDx * 0.32 : rawDx;
        applyTrackOffset(currentDx, false);
      }
    },
    { passive: false }
  );

  function finishSwipe() {
    if (!swipeActive) return;
    const wasHorizontal = swipeLocked === 'horizontal';
    swipeActive = false;
    swipeLocked = 'none';

    if (!wasHorizontal) {
      applyTrackOffset(0, false);
      return;
    }

    lastSwipeAt = Date.now();
    const dt = Math.max(1, lastSwipeAt - startTime);
    const velocity = Math.abs(currentDx) / dt; // px/ms
    const stageWidth = lbViewport!.clientWidth || window.innerWidth || 390;
    const distThreshold = Math.min(80, stageWidth * 0.22);
    const shouldAdvance =
      Math.abs(currentDx) > distThreshold || (Math.abs(currentDx) > 28 && velocity > 0.35);

    if (shouldAdvance && currentDx < 0 && currentIdx < currentGallery.length - 1) {
      goTo(currentIdx + 1, true);
    } else if (shouldAdvance && currentDx > 0 && currentIdx > 0) {
      goTo(currentIdx - 1, true);
    } else {
      applyTrackOffset(0, true);
    }
    currentDx = 0;
  }

  lbStage.addEventListener('touchend', finishSwipe, { passive: true });
  lbStage.addEventListener('touchcancel', finishSwipe, { passive: true });

  return { open, close, goTo };
}
