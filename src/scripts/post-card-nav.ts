const INTERACTIVE_SELECTOR = [
  'a',
  'button',
  'input',
  'textarea',
  'select',
  'label',
  'summary',
  'img',
  'video',
  'audio',
  '.audio-wave-bar',
  '.audio-card',
  '.study-audio-card',
  '.study-video-card',
  '.video-poster-overlay',
  '.inline-attachment-card',
  '.comments-panel',
  '.prose-code-copy',
  '[data-lightbox-src]',
  '[data-no-card-nav]',
].join(',');

const TIMELINE_SCROLL_KEY = 'mr_song_timeline_scroll_state';

function saveTimelineScrollPosition(): void {
  if (window.location.pathname !== '/timeline') return;
  try {
    sessionStorage.setItem(
      TIMELINE_SCROLL_KEY,
      JSON.stringify({ y: Math.round(window.scrollY), ts: Date.now(), search: window.location.search })
    );
  } catch (err) {
    void err;
  }
}

function restoreTimelineScrollPosition(): void {
  if (window.location.pathname !== '/timeline') return;
  try {
    const raw = sessionStorage.getItem(TIMELINE_SCROLL_KEY);
    if (!raw) return;
    sessionStorage.removeItem(TIMELINE_SCROLL_KEY);
    const parsed = JSON.parse(raw) as { y?: number; ts?: number; search?: string };
    if (
      parsed &&
      typeof parsed.y === 'number' &&
      parsed.y > 40 &&
      parsed.search === window.location.search &&
      Date.now() - (parsed.ts || 0) < 10 * 60 * 1000
    ) {
      requestAnimationFrame(() => window.scrollTo(0, parsed.y!));
    }
  } catch (err) {
    void err;
  }
}

export function initPostCardNavigation(): void {
  restoreTimelineScrollPosition();

  // 1. Twitter-style whole-card click-to-detail navigation on timeline & search cards
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0) return;
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const card = target.closest<HTMLElement>('[data-post-url]');
    if (!card) return;
    const url = card.dataset.postUrl;
    if (!url) return;

    if (target.closest(INTERACTIVE_SELECTOR)) return;

    const sel = window.getSelection?.()?.toString().trim();
    if (sel) return;

    if (ev.metaKey || ev.ctrlKey) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    saveTimelineScrollPosition();
    window.location.href = url;
  });

  // Also capture scroll when clicking direct <a href="/post/..."> links on timeline
  document.addEventListener('click', (ev) => {
    const copyBtn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('.prose-code-copy');
    if (copyBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      const text = copyBtn.closest('.prose-code-card')?.querySelector('pre code')?.textContent || '';
      if (text && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => {
            const prev = copyBtn.textContent || '复制';
            copyBtn.textContent = '已复制 ✓';
            setTimeout(() => {
              copyBtn.textContent = prev;
            }, 1500);
          },
          () => {}
        );
      }
      return;
    }

    const link = (ev.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="/post/"]');
    if (link && !ev.metaKey && !ev.ctrlKey) {
      saveTimelineScrollPosition();
    }
  });

  // 2. Smart "← 返回" button on post detail pages (supports coming from timeline, search, or another post)
  const backBtn = document.getElementById('btn-post-smart-back') as HTMLAnchorElement | null;
  backBtn?.addEventListener('click', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    if (
      document.referrer &&
      document.referrer.startsWith(window.location.origin + '/') &&
      document.referrer !== window.location.href &&
      window.history.length > 1
    ) {
      ev.preventDefault();
      window.history.back();
    }
  });
}
