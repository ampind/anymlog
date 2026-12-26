/**
 * Mobile List-mode native App-style Pull-to-Refresh ("下拉刷新" → "松手刷新" → "正在检查更新…" → reload or "已经是最新的内容了").
 * Works identically on iOS Chrome/Safari and Android Pixel Chrome, including empty-state pages.
 */
export function initListTopPullHint(): void {
  const wrapper = document.getElementById('scroll-view-wrapper');
  const marker = document.getElementById('list-top-marker');
  const labelEl = document.getElementById('list-top-marker-label');
  if (!wrapper || !marker || !labelEl) return;

  const ARM_HEIGHT = 48;
  const MAX_HEIGHT = 64;
  const REST_HEIGHT = 44;

  let tracking = false;
  let pulling = false;
  let armed = false;
  let checking = false;
  let startX = 0;
  let startY = 0;

  function setLabel(text: string, highlight = false) {
    labelEl!.textContent = text;
    labelEl!.classList.toggle('text-primary', highlight);
    labelEl!.classList.toggle('font-medium', highlight);
    labelEl!.classList.toggle('text-on-surface-variant/65', !highlight);
  }

  function collapseMarker(animate: boolean) {
    marker!.style.transition = animate
      ? 'height 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out'
      : 'none';
    marker!.style.height = '0px';
    marker!.style.opacity = '0';
  }

  function getCurrentSlugs(): string {
    return Array.from(
      document.querySelectorAll<HTMLElement>('#scroll-view-wrapper .timeline-item[data-post-slug]')
    )
      .map((el) => el.dataset.postSlug || '')
      .filter(Boolean)
      .join(',');
  }

  function extractSlugsFromHtml(html: string): string {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return Array.from(
      doc.querySelectorAll<HTMLElement>('#scroll-view-wrapper .timeline-item[data-post-slug]')
    )
      .map((el) => el.dataset.postSlug || '')
      .filter(Boolean)
      .join(',');
  }

  async function runRefreshCheck() {
    checking = true;
    marker!.style.transition = 'height 180ms ease-out, opacity 160ms ease-out';
    marker!.style.height = `${REST_HEIGHT}px`;
    marker!.style.opacity = '1';
    setLabel('正在检查更新…', false);

    try {
      const res = await fetch(window.location.href, {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'pull-refresh' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const latestSlugs = extractSlugsFromHtml(html);
      const currentSlugs = getCurrentSlugs();

      if (latestSlugs !== currentSlugs) {
        setLabel('发现新内容，正在更新…', true);
        window.location.reload();
        return;
      }

      setLabel('已经是最新的内容了', false);
      window.setTimeout(() => {
        collapseMarker(true);
        checking = false;
      }, 650);
    } catch {
      setLabel('暂时无法刷新，请稍后再试', false);
      window.setTimeout(() => {
        collapseMarker(true);
        checking = false;
      }, 900);
    }
  }

  wrapper.addEventListener(
    'touchstart',
    (e: TouchEvent) => {
      if (
        checking ||
        window.innerWidth >= 1024 ||
        document.documentElement.classList.contains('is-folio-mode') ||
        e.touches.length !== 1 ||
        window.scrollY > 1
      ) {
        tracking = false;
        pulling = false;
        armed = false;
        return;
      }
      tracking = true;
      pulling = false;
      armed = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    },
    { passive: true }
  );

  wrapper.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (!tracking || checking || e.touches.length !== 1) return;
      if (window.scrollY > 1) {
        tracking = false;
        if (pulling) {
          pulling = false;
          armed = false;
          collapseMarker(true);
        }
        return;
      }

      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      if (!pulling) {
        if (dy > 8 && dy > Math.abs(dx)) {
          pulling = true;
          marker.style.transition = 'none';
          setLabel('下拉刷新', false);
        } else if (dy < -6 || Math.abs(dx) > 10) {
          tracking = false;
          return;
        } else {
          return;
        }
      }

      if (pulling && dy > 0) {
        e.preventDefault();
        const dampedH = Math.min(MAX_HEIGHT, dy * 0.45);
        marker.style.height = `${dampedH.toFixed(1)}px`;
        marker.style.opacity = String(Math.min(1, dampedH / 30).toFixed(2));
        const nextArmed = dampedH >= ARM_HEIGHT;
        if (nextArmed !== armed) {
          armed = nextArmed;
          setLabel(armed ? '松手刷新' : '下拉刷新', armed);
        }
      }
    },
    { passive: false }
  );

  const endPull = () => {
    tracking = false;
    if (!pulling) return;
    const shouldRefresh = armed;
    pulling = false;
    armed = false;
    if (shouldRefresh) {
      void runRefreshCheck();
    } else {
      collapseMarker(true);
    }
  };

  wrapper.addEventListener('touchend', endPull, { passive: true });
  wrapper.addEventListener('touchcancel', () => {
    tracking = false;
    if (!pulling) return;
    pulling = false;
    armed = false;
    collapseMarker(true);
  });
}
