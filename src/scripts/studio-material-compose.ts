import { enableGentleAutoAnimate } from './gentle-auto-animate';

export interface MaterialPostItem {
  slug: string;
  skill: string;
  skillName?: string;
  title?: string;
  createdAt?: string;
  displayTime?: string;
  tags?: string[];
  markdown?: string;
  media?: any[];
}

export function buildMaterialComposePrompt(posts: MaterialPostItem[]): {
  promptText: string;
  images: any[];
} {
  const images: any[] = [];
  const seenSrc = new Set<string>();
  const blocks = posts.map((p, idx) => {
    const dateStr = (p.displayTime || p.createdAt || '').slice(0, 10);
    const titlePart = p.title ? `《${p.title}》` : p.skillName || p.skill;
    const tagsPart = Array.isArray(p.tags) && p.tags.length > 0 ? ` [${p.tags.map((t) => `#${t}`).join(' ')}]` : '';
    const body = String(p.markdown || '').trim().slice(0, 1200);
    if (Array.isArray(p.media)) {
      for (const m of p.media) {
        if (m && m.type === 'image' && typeof m.src === 'string' && !seenSrc.has(m.src) && images.length < 6) {
          seenSrc.add(m.src);
          images.push(m);
        }
      }
    }
    return `【素材 ${idx + 1} · ${dateStr} · ${titlePart}${tagsPart}】\n${body}`;
  });

  const promptText = `请结合以下 ${posts.length} 条碎片素材，忠实保留原有事实细节与真实感受，为我整合并起草一篇结构清晰的深度长文（skill=article）：\n\n${blocks.join('\n\n')}`;
  return { promptText, images };
}

export function createMaterialComposerController(opts: {
  barEl: HTMLElement | null;
  countEl: HTMLElement | null;
  chipsEl: HTMLElement | null;
  composeBtn: HTMLButtonElement | null;
  clearBtn: HTMLButtonElement | null;
  getAllPosts: () => MaterialPostItem[];
  onSelectionChange?: () => void;
  onCompose: (payload: { promptText: string; images: any[]; count: number }) => Promise<void> | void;
}) {
  const selected = new Set<string>();
  enableGentleAutoAnimate(opts.chipsEl, 180);

  function getShortLabel(p: MaterialPostItem): string {
    const raw = (p.title || '').trim() || String(p.markdown || '').replace(/[#>*`\[\]()_~-]/g, ' ').replace(/\s+/g, ' ').trim();
    return raw ? raw.slice(0, 22) : p.slug;
  }

  function renderChips(): void {
    const chipsEl = opts.chipsEl;
    if (!chipsEl) return;
    const allBySlug = new Map(opts.getAllPosts().map((p) => [p.slug, p]));
    // Incrementally remove unselected chips and append newly selected ones so AutoAnimate runs smoothly
    const existing = new Map<string, HTMLElement>();
    chipsEl.querySelectorAll<HTMLElement>('[data-chip-slug]').forEach((el) => {
      const s = el.dataset.chipSlug || '';
      if (!selected.has(s) || !allBySlug.has(s)) {
        el.remove();
      } else {
        existing.set(s, el);
      }
    });
    for (const slug of selected) {
      const post = allBySlug.get(slug);
      if (!post) {
        selected.delete(slug);
        continue;
      }
      if (existing.has(slug)) continue;
      const chip = document.createElement('span');
      chip.dataset.chipSlug = slug;
      chip.className =
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-surface-container-lowest border border-outline-variant font-body text-[12px] text-on-surface shrink-0';
      const label = document.createElement('span');
      label.className = 'truncate max-w-[140px] lg:max-w-[190px]';
      label.textContent = getShortLabel(post);
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.setAttribute('aria-label', `移出素材 ${label.textContent}`);
      rmBtn.className = 'text-on-surface-variant hover:text-accent leading-none transition-colors';
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', () => {
        selected.delete(slug);
        syncBar();
        opts.onSelectionChange?.();
      });
      chip.appendChild(label);
      chip.appendChild(rmBtn);
      chipsEl.appendChild(chip);
    }
  }

  let clearChipsTimer: number | null = null;

  function syncBar(): void {
    const n = selected.size;
    if (opts.countEl) opts.countEl.textContent = String(n);
    if (clearChipsTimer !== null) {
      window.clearTimeout(clearChipsTimer);
      clearChipsTimer = null;
    }
    if (n > 0) {
      renderChips();
      if (opts.barEl) {
        opts.barEl.classList.add('is-open');
        opts.barEl.setAttribute('aria-hidden', 'false');
        opts.barEl.removeAttribute('inert');
      }
    } else if (opts.barEl) {
      opts.barEl.classList.remove('is-open');
      opts.barEl.setAttribute('aria-hidden', 'true');
      opts.barEl.setAttribute('inert', '');
      clearChipsTimer = window.setTimeout(() => {
        clearChipsTimer = null;
        if (selected.size === 0) renderChips();
      }, 270);
    } else {
      renderChips();
    }
  }

  function toggleSlug(slug: string, force?: boolean): boolean {
    const next = typeof force === 'boolean' ? force : !selected.has(slug);
    if (next) selected.add(slug);
    else selected.delete(slug);
    syncBar();
    opts.onSelectionChange?.();
    return next;
  }

  function removeSlug(slug: string): void {
    if (!selected.has(slug)) return;
    selected.delete(slug);
    syncBar();
    opts.onSelectionChange?.();
  }

  function isSelected(slug: string): boolean {
    return selected.has(slug);
  }

  function clear(): void {
    selected.clear();
    syncBar();
    opts.onSelectionChange?.();
  }

  opts.clearBtn?.addEventListener('click', () => clear());

  opts.composeBtn?.addEventListener('click', async () => {
    if (selected.size === 0) return;
    const picked = opts.getAllPosts().filter((p) => selected.has(p.slug));
    if (picked.length === 0) return;
    const { promptText, images } = buildMaterialComposePrompt(picked);
    clear();
    await opts.onCompose({ promptText, images, count: picked.length });
  });

  syncBar();
  return { toggleSlug, removeSlug, isSelected, clear, syncBar };
}
