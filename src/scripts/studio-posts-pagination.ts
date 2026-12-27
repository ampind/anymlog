/**
 * Month-based pagination helper & UI controller for Studio Posts Management (`view-posts`).
 * Groups posts by natural calendar month (YYYY-MM), auto-skips empty months,
 * and seamlessly shows all cross-month matches when a search query is active.
 */

export interface MonthBucket {
  month: string; // YYYY-MM
  label: string; // YYYY年MM月
  count: number;
}

export function extractPostMonth(post: { displayTime?: string; createdAt?: string }): string {
  const raw = String(post.displayTime || post.createdAt || '').trim();
  const match = /^(\d{4})-(\d{2})/.exec(raw);
  return match ? `${match[1]}-${match[2]}` : '未知';
}

export function formatMonthLabel(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  return `${m[1]}年${Number(m[2])}月`;
}

export function computeAvailableMonths(
  posts: Array<{ displayTime?: string; createdAt?: string }>
): MonthBucket[] {
  const counts = new Map<string, number>();
  for (const p of posts) {
    const m = extractPostMonth(p);
    counts.set(m, (counts.get(m) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, count]) => ({
      month,
      label: formatMonthLabel(month),
      count,
    }));
}

export function filterPostsByMonth<T extends { displayTime?: string; createdAt?: string }>(
  posts: T[],
  selectedMonth: string,
  hasActiveSearch: boolean
): T[] {
  if (hasActiveSearch || selectedMonth === 'all') return posts;
  return posts.filter((p) => extractPostMonth(p) === selectedMonth);
}

export interface MonthPaginationController {
  getSelectedMonth: () => string;
  setSelectedMonth: (month: string) => void;
  syncAndSlice: <T extends { displayTime?: string; createdAt?: string }>(
    filteredPosts: T[],
    hasActiveSearch: boolean
  ) => T[];
}

export function createMonthPaginationController(opts: {
  topPrevBtns: Array<HTMLButtonElement | null>;
  topNextBtns: Array<HTMLButtonElement | null>;
  topSelects: Array<HTMLSelectElement | null>;
  bottomBarEl: HTMLElement | null;
  onChange: () => void;
}): MonthPaginationController {
  let selectedMonth = '';
  let cachedBuckets: MonthBucket[] = [];

  function setSelectedMonth(next: string): void {
    if (selectedMonth === next) return;
    selectedMonth = next;
    opts.onChange();
  }

  function stepOlder(): void {
    if (cachedBuckets.length === 0) return;
    if (selectedMonth === 'all') {
      setSelectedMonth(cachedBuckets[0].month);
      return;
    }
    const idx = cachedBuckets.findIndex((b) => b.month === selectedMonth);
    if (idx >= 0 && idx + 1 < cachedBuckets.length) {
      setSelectedMonth(cachedBuckets[idx + 1].month);
    }
  }

  function stepNewer(): void {
    if (cachedBuckets.length === 0 || selectedMonth === 'all') return;
    const idx = cachedBuckets.findIndex((b) => b.month === selectedMonth);
    if (idx > 0) {
      setSelectedMonth(cachedBuckets[idx - 1].month);
    }
  }

  opts.topPrevBtns.forEach((btn) => btn?.addEventListener('click', stepOlder));
  opts.topNextBtns.forEach((btn) => btn?.addEventListener('click', stepNewer));
  opts.topSelects.forEach((sel) =>
    sel?.addEventListener('change', () => {
      setSelectedMonth(sel.value || 'all');
    })
  );

  function syncTopControls(totalCount: number, hasActiveSearch: boolean): void {
    const idx = cachedBuckets.findIndex((b) => b.month === selectedMonth);
    const canOlder = !hasActiveSearch && selectedMonth !== 'all' && idx >= 0 && idx + 1 < cachedBuckets.length;
    const canNewer = !hasActiveSearch && selectedMonth !== 'all' && idx > 0;

    opts.topPrevBtns.forEach((btn) => {
      if (!btn) return;
      btn.disabled = !canOlder;
      btn.classList.toggle('opacity-40', !canOlder);
      btn.classList.toggle('cursor-not-allowed', !canOlder);
    });
    opts.topNextBtns.forEach((btn) => {
      if (!btn) return;
      btn.disabled = !canNewer;
      btn.classList.toggle('opacity-40', !canNewer);
      btn.classList.toggle('cursor-not-allowed', !canNewer);
    });

    opts.topSelects.forEach((sel) => {
      if (!sel) return;
      sel.disabled = hasActiveSearch;
      if (hasActiveSearch) {
        sel.innerHTML = `<option value="search">命中 ${totalCount} 篇</option>`;
        return;
      }
      const optionsHtml = cachedBuckets
        .map((b) => `<option value="${b.month}">${b.label} (${b.count})</option>`)
        .join('');
      const allOpt = `<option value="all">全部月份 (${totalCount})</option>`;
      sel.innerHTML = optionsHtml + allOpt;
      sel.value = selectedMonth || 'all';
    });
  }

  function renderBottomBar(hasActiveSearch: boolean): void {
    const bar = opts.bottomBarEl;
    if (!bar) return;
    if (hasActiveSearch || selectedMonth === 'all' || cachedBuckets.length <= 1) {
      bar.hidden = true;
      bar.replaceChildren();
      return;
    }

    const idx = cachedBuckets.findIndex((b) => b.month === selectedMonth);
    const olderBucket = idx >= 0 && idx + 1 < cachedBuckets.length ? cachedBuckets[idx + 1] : null;
    const newerBucket = idx > 0 ? cachedBuckets[idx - 1] : null;

    // Show a compact window of up to 5 month pills centered around current month,
    // ordered chronologically left-to-right (older on left, newer on right) to match the ← / → buttons.
    const maxPills = 5;
    let start = Math.max(0, idx - 2);
    const end = Math.min(cachedBuckets.length, start + maxPills);
    if (end - start < maxPills) start = Math.max(0, end - maxPills);
    const visibleBuckets = cachedBuckets.slice(start, end).reverse();

    const pillsHtml = visibleBuckets
      .map((b) => {
        const active = b.month === selectedMonth;
        const cls = active
          ? 'px-2.5 py-1 rounded bg-primary text-on-primary font-mono text-[12px] font-medium transition-colors'
          : 'px-2.5 py-1 rounded border border-outline-variant bg-surface-container-lowest font-mono text-[12px] text-on-surface-variant hover:border-primary hover:text-primary transition-colors';
        return `<button type="button" data-month-pill="${b.month}" class="${cls}">${b.month}</button>`;
      })
      .join('');

    bar.hidden = false;
    bar.innerHTML = `
      <button type="button" data-month-step="older" ${olderBucket ? '' : 'disabled'} class="px-3 py-1.5 rounded border border-outline-variant ${
        olderBucket
          ? 'bg-surface-container-lowest text-on-surface-variant hover:border-primary hover:text-primary'
          : 'bg-surface-container-low text-on-surface-variant/45 cursor-not-allowed'
      } font-body text-[12px] transition-colors">${olderBucket ? `← ${olderBucket.label}` : '← 已是最早'}</button>
      <div class="hidden sm:flex items-center gap-1.5" role="group" aria-label="快捷月份切换">${pillsHtml}</div>
      <button type="button" data-month-step="newer" ${newerBucket ? '' : 'disabled'} class="px-3 py-1.5 rounded border border-outline-variant ${
        newerBucket
          ? 'bg-surface-container-lowest text-on-surface-variant hover:border-primary hover:text-primary'
          : 'bg-surface-container-low text-on-surface-variant/45 cursor-not-allowed'
      } font-body text-[12px] transition-colors">${newerBucket ? `${newerBucket.label} →` : '暂无更新 →'}</button>
    `;

    bar.querySelector('[data-month-step="older"]')?.addEventListener('click', stepOlder);
    bar.querySelector('[data-month-step="newer"]')?.addEventListener('click', stepNewer);
    bar.querySelectorAll<HTMLButtonElement>('[data-month-pill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.monthPill;
        if (m) setSelectedMonth(m);
      });
    });
  }

  function syncAndSlice<T extends { displayTime?: string; createdAt?: string }>(
    filteredPosts: T[],
    hasActiveSearch: boolean
  ): T[] {
    cachedBuckets = computeAvailableMonths(filteredPosts);
    if (cachedBuckets.length === 0) {
      selectedMonth = 'all';
    } else if (!selectedMonth || (selectedMonth !== 'all' && !cachedBuckets.some((b) => b.month === selectedMonth))) {
      selectedMonth = cachedBuckets[0].month;
    }

    syncTopControls(filteredPosts.length, hasActiveSearch);
    renderBottomBar(hasActiveSearch);
    return filterPostsByMonth(filteredPosts, selectedMonth, hasActiveSearch);
  }

  return {
    getSelectedMonth: () => selectedMonth,
    setSelectedMonth,
    syncAndSlice,
  };
}
