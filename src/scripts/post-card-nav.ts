import { attachSwipeRightBack } from './swipe-back-gesture';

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
const ACTIVE_VT_SLUG_KEY = 'mr_song_active_vt_slug';

function safeVtToken(slug: string): string {
  return slug.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clearSharedPostVtNames(): void {
  document.querySelectorAll<HTMLElement>('[data-vt-assigned="1"]').forEach((el) => {
    el.style.viewTransitionName = '';
    delete el.dataset.vtAssigned;
  });
}

function isInViewportForVt(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.top >= 56 && r.bottom <= window.innerHeight;
}

function assignSharedPostVtNames(card: HTMLElement | null): void {
  if (!card) return;
  // Shared-element title/cover flight is desktop-only (>= 1024px); mobile keeps crisp direct navigation
  if (window.innerWidth < 1024) {
    clearSharedPostVtNames();
    try {
      sessionStorage.removeItem(ACTIVE_VT_SLUG_KEY);
    } catch {
      // Ignore
    }
    return;
  }
  const slug = card.dataset.postSlug || '';
  if (!slug) return;
  clearSharedPostVtNames();
  const token = safeVtToken(slug);
  let assigned = false;
  const titleEl = card.querySelector<HTMLElement>('h2, h3');
  if (titleEl && isInViewportForVt(titleEl)) {
    titleEl.style.viewTransitionName = `post-title-${token}`;
    titleEl.dataset.vtAssigned = '1';
    assigned = true;
  }
  const coverFigure = card.querySelector<HTMLElement>('a > figure');
  if (coverFigure && isInViewportForVt(coverFigure)) {
    coverFigure.style.viewTransitionName = `post-cover-${token}`;
    coverFigure.dataset.vtAssigned = '1';
    assigned = true;
  }
  try {
    if (assigned) sessionStorage.setItem(ACTIVE_VT_SLUG_KEY, slug);
    else sessionStorage.removeItem(ACTIVE_VT_SLUG_KEY);
  } catch {
    // Ignore storage errors
  }
}

function saveTimelineScrollPosition(): void {
  if (window.location.pathname !== '/timeline') return;
  try {
    const expandedSlugs: string[] = [];
    const openCommentSlugs: string[] = [];
    document.querySelectorAll<HTMLElement>('#scroll-view-wrapper .post-card-root[data-post-slug]').forEach((card) => {
      const slug = card.dataset.postSlug || '';
      if (!slug) return;
      const expandBtn = card.querySelector<HTMLButtonElement>('.btn-expand-content');
      if (expandBtn?.getAttribute('aria-expanded') === 'true') {
        expandedSlugs.push(slug);
      }
      const commentsPanel = card.querySelector<HTMLElement>('.comments-panel');
      if (commentsPanel && commentsPanel.classList.contains('is-open')) {
        openCommentSlugs.push(slug);
      }
    });
    sessionStorage.setItem(
      TIMELINE_SCROLL_KEY,
      JSON.stringify({
        y: Math.round(window.scrollY),
        ts: Date.now(),
        search: window.location.search,
        expandedSlugs,
        openCommentSlugs,
      })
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
    const parsed = JSON.parse(raw) as {
      y?: number;
      ts?: number;
      search?: string;
      expandedSlugs?: string[];
      openCommentSlugs?: string[];
    };
    if (
      !parsed ||
      parsed.search !== window.location.search ||
      Date.now() - (parsed.ts || 0) >= 10 * 60 * 1000
    ) {
      return;
    }

    // Suppress page fade-in animation & browser auto-scroll clobbering on non-BFCache back-restore
    document.documentElement.classList.add('vt-porch-handled');
    const hadManualScroll = 'scrollRestoration' in window.history;
    if (hadManualScroll) {
      window.history.scrollRestoration = 'manual';
    }

    const loc = (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ || 'zh-CN';
    const showLessLabel = loc === 'en' ? 'Show less ▴' : loc === 'zh-TW' ? '收起內容 ▴' : '收起内容 ▴';

    // 1. Directly restore expanded long cards synchronously (no dependency on click listener binding order)
    if (Array.isArray(parsed.expandedSlugs)) {
      for (const slug of parsed.expandedSlugs) {
        const card = document.querySelector<HTMLElement>(
          `#scroll-view-wrapper .post-card-root[data-post-slug="${CSS.escape(slug)}"]`
        );
        if (!card) continue;
        const expandBtn = card.querySelector<HTMLButtonElement>('.btn-expand-content');
        const clampBody = card.querySelector<HTMLElement>('.foldable-stream-body');
        const expandedArticleBody = card.querySelector<HTMLElement>('.expanded-content');
        const articleExcerpt = card.querySelector<HTMLElement>('.article-excerpt');
        const extraGalleryItems = card.querySelectorAll<HTMLElement>('.extra-gallery-item');
        const moreBadge = card.querySelector<HTMLElement>('.gallery-more-badge');
        if (expandBtn) {
          expandBtn.hidden = false;
          expandBtn.setAttribute('aria-expanded', 'true');
          const label = expandBtn.querySelector('span');
          if (label) label.textContent = showLessLabel;
        }
        if (clampBody) clampBody.classList.remove('stream-body-folded');
        if (expandedArticleBody) expandedArticleBody.hidden = false;
        if (articleExcerpt) articleExcerpt.hidden = true;
        extraGalleryItems.forEach((el) => {
          el.hidden = false;
        });
        if (moreBadge) moreBadge.hidden = true;
      }
    }

    // 2. Restore any open comments panel immediately without animation lag
    if (Array.isArray(parsed.openCommentSlugs)) {
      for (const slug of parsed.openCommentSlugs) {
        const card = document.querySelector<HTMLElement>(
          `#scroll-view-wrapper .post-card-root[data-post-slug="${CSS.escape(slug)}"]`
        );
        const panel = card?.querySelector<HTMLElement>('.comments-panel');
        const toggleBtn = card?.querySelector<HTMLButtonElement>('.toggle-comments');
        if (panel && !panel.classList.contains('is-open')) {
          panel.style.transition = 'none';
          panel.classList.add('is-open');
          panel.setAttribute('aria-hidden', 'false');
          panel.removeAttribute('inert');
          toggleBtn?.setAttribute('aria-expanded', 'true');
          void panel.offsetHeight;
          panel.style.transition = '';
        }
      }
    }

    // 3. Apply saved Y scroll position across immediate, rAF, and pageshow so browser never resets it to 0
    if (typeof parsed.y === 'number' && parsed.y > 40) {
      const targetY = parsed.y;
      window.scrollTo(0, targetY);
      requestAnimationFrame(() => window.scrollTo(0, targetY));
      window.addEventListener(
        'pageshow',
        () => {
          window.scrollTo(0, targetY);
          if (hadManualScroll) {
            window.setTimeout(() => {
              window.history.scrollRestoration = 'auto';
            }, 120);
          }
        },
        { once: true }
      );
    } else if (hadManualScroll) {
      window.setTimeout(() => {
        window.history.scrollRestoration = 'auto';
      }, 120);
    }
  } catch (err) {
    void err;
  }
}

export function initPostCardNavigation(): void {
  restoreTimelineScrollPosition();

  // Persist scroll & expanded states on any navigation leaving /timeline (including browser back/forward)
  if (window.location.pathname === '/timeline') {
    window.addEventListener('pagehide', saveTimelineScrollPosition);
    window.addEventListener('pageshow', (ev) => {
      if (ev.persisted) clearSharedPostVtNames();
    });
  }

  // Restore matching shared element names briefly when navigating back from a detail page
  if (window.location.pathname === '/timeline') {
    window.addEventListener('pagereveal', () => {
      try {
        const lastSlug = sessionStorage.getItem(ACTIVE_VT_SLUG_KEY);
        if (lastSlug) {
          sessionStorage.removeItem(ACTIVE_VT_SLUG_KEY);
          const card = document.querySelector<HTMLElement>(
            `.post-card-root[data-post-slug="${CSS.escape(lastSlug)}"]`
          );
          if (card) {
            assignSharedPostVtNames(card);
            window.setTimeout(clearSharedPostVtNames, 450);
          }
        }
      } catch {
        // Ignore
      }
    });
  }

  // 1. Twitter-style whole-card click-to-detail navigation on timeline & search cards
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0) return;
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const card = target.closest<HTMLElement>('[data-post-url]');
    if (!card) return;
    const url = card.dataset.postUrl;
    if (!url) return;

    if (target.closest(INTERACTIVE_SELECTOR)) {
      const anchor = target.closest<HTMLAnchorElement>('a[href^="/post/"]');
      if (anchor && !ev.metaKey && !ev.ctrlKey) {
        assignSharedPostVtNames(card);
        saveTimelineScrollPosition();
      }
      return;
    }

    const sel = window.getSelection?.()?.toString().trim();
    if (sel) return;

    if (ev.metaKey || ev.ctrlKey) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    assignSharedPostVtNames(card);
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

  // 2. Smart "← 返回" buttons on post detail pages (BOTH desktop #btn-post-smart-back & mobile #btn-mobile-header-back)
  // Using history.back() preserves BFCache on mobile Safari/Chrome so the timeline doesn't reload or collapse expanded cards!
  const smartBackButtons = [
    document.getElementById('btn-post-smart-back'),
    document.getElementById('btn-mobile-header-back'),
  ].filter((el): el is HTMLAnchorElement => Boolean(el));

  smartBackButtons.forEach((backBtn) => {
    backBtn.addEventListener('click', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      const fallbackHref = backBtn.getAttribute('href') || '/timeline';
      const canUseHistoryBack =
        Boolean(document.referrer) &&
        document.referrer.startsWith(window.location.origin + '/') &&
        document.referrer !== window.location.href &&
        window.history.length > 1;
      if (!canUseHistoryBack) return;

      ev.preventDefault();
      const startHref = window.location.href;
      let leftPage = false;
      const markLeft = () => {
        leftPage = true;
      };
      window.addEventListener('pagehide', markLeft, { once: true });
      window.history.back();
      // Safety fallback: if mobile browser history.back() stalls or stays on same URL, navigate directly
      window.setTimeout(() => {
        window.removeEventListener('pagehide', markLeft);
        if (!leftPage && window.location.href === startHref) {
          window.location.href = fallbackHref;
        }
      }, 320);
    });
  });

  // 3. Mobile swipe-right-to-go-back gesture on post detail pages (works for both List & Folio origins)
  if (window.location.pathname.startsWith('/post/')) {
    const mobileBackBtn = document.getElementById('btn-mobile-header-back') as HTMLAnchorElement | null;
    const detailMain = document.querySelector<HTMLElement>('main');
    attachSwipeRightBack({
      target: detailMain,
      canStart: () => {
        const lb = document.getElementById('sanctuary-lightbox');
        const editModal = document.getElementById('post-edit-modal');
        const attModal = document.getElementById('attachment-preview-modal');
        return Boolean(
          (!lb || lb.hidden) &&
            (!editModal || editModal.hidden) &&
            (!attModal || attModal.hidden)
        );
      },
      onBack: () => {
        if (mobileBackBtn) mobileBackBtn.click();
        else window.history.back();
      },
    });
  }
}
