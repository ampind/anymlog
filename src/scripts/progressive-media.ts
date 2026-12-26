/**
 * Frontend progressive image loader & smart preloader:
 * 1. Shows a restrained centered loading spinner over unloaded images and fades them in cleanly.
 * 2. Uses IntersectionObserver (1000px lookahead) to preload upcoming lazy images 1–2 screens ahead.
 * 3. Preloads full-resolution `data-full-src` originals on hover/touchstart before opening Lightbox.
 */

const preloadedUrls = new Set<string>();

function preloadImageUrl(url: string | undefined | null): void {
  if (!url || preloadedUrls.has(url)) return;
  preloadedUrls.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
}

function attachImageLoader(img: HTMLImageElement): void {
  if (img.dataset.progressiveBound === '1') return;
  img.dataset.progressiveBound = '1';

  // Hover/touchstart preloading of full-res original when displaying WebP thumbnail
  const fullSrc = img.dataset.fullSrc;
  if (fullSrc && fullSrc !== img.getAttribute('src')) {
    const warmFull = () => preloadImageUrl(fullSrc);
    img.addEventListener('pointerenter', warmFull, { once: true, passive: true });
    img.addEventListener('touchstart', warmFull, { once: true, passive: true });
  }

  // Already decoded from browser cache — zero flicker
  if (img.complete && img.naturalWidth > 0) return;

  let host: HTMLElement | null = img.parentElement;
  if (!host) return;

  // If the image sits directly inside a multi-image grid or prose paragraph, wrap it in a minimal
  // relative container so the centered spinner strictly overlays this image alone.
  if (host.querySelectorAll(':scope > img').length > 1 || host.tagName === 'P') {
    const wrap = document.createElement('span');
    wrap.className = 'relative block overflow-hidden';
    host.insertBefore(wrap, img);
    wrap.appendChild(img);
    host = wrap;
  } else {
    const hostStyle = window.getComputedStyle(host);
    if (hostStyle.position === 'static') {
      host.style.position = 'relative';
    }
  }

  const overlay = document.createElement('div');
  overlay.className =
    'media-loading-overlay absolute inset-0 z-[2] flex items-center justify-center bg-surface-container-low/75 pointer-events-none transition-opacity duration-200';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML =
    '<span class="w-5 h-5 rounded-full border-2 border-outline-variant/60 border-t-primary animate-spin"></span>';

  img.style.transition = 'opacity 220ms ease';
  img.style.opacity = '0';
  host.appendChild(overlay);

  let settled = false;
  const done = () => {
    if (settled) return;
    settled = true;
    img.style.opacity = '1';
    overlay.style.opacity = '0';
    window.setTimeout(() => overlay.remove(), 220);
  };

  img.addEventListener('load', done, { once: true });
  img.addEventListener('error', done, { once: true });

  // Double-check in case image finished between initial check and listener bind
  if (img.complete && img.naturalWidth > 0) {
    done();
  }
}

export function initProgressiveMediaLoader(): void {
  const selector = 'article img, .folio-page img, .post-detail-media img';
  const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(selector));
  imgs.forEach(attachImageLoader);

  // Lookahead preloader: warm upcoming lazy images ~1.5 viewports before scrolling into view
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const img = entry.target as HTMLImageElement;
          observer.unobserve(img);
          if (img.loading === 'lazy') {
            img.loading = 'eager';
          }
          const src = img.getAttribute('src');
          if (src && !(img.complete && img.naturalWidth > 0)) {
            preloadImageUrl(src);
          }
        }
      },
      { rootMargin: '1000px 0px' }
    );

    imgs.forEach((img) => {
      if (!(img.complete && img.naturalWidth > 0)) {
        observer.observe(img);
      }
    });
  }
}
