import { syncTagsIntoMarkdownFrontmatter } from './studio-publish-helpers';
import { enableGentleAutoAnimate } from './gentle-auto-animate';

export interface StudioTagStat {
  tag: string;
  count: number;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function highlightMatchHtml(tag: string, query: string): string {
  const lowerTag = tag.toLowerCase();
  const lowerQ = query.toLowerCase();
  const idx = lowerTag.indexOf(lowerQ);
  if (idx < 0 || !lowerQ) return `#${escapeHtml(tag)}`;
  const before = escapeHtml(tag.slice(0, idx));
  const hit = escapeHtml(tag.slice(idx, idx + query.length));
  const after = escapeHtml(tag.slice(idx + query.length));
  return `#${before}<strong class="font-semibold text-primary">${hit}</strong>${after}`;
}

export function renderInteractiveTagEditorV2(params: {
  draft: any;
  allTagStats: StudioTagStat[];
  sourceEditor: HTMLTextAreaElement | null;
  onUpdated: () => void;
}): HTMLElement {
  const { draft, allTagStats, sourceEditor, onUpdated } = params;
  const section = document.createElement('div');
  section.id = 'drawer-tag-editor';
  section.className = 'pt-gutter-md border-t border-outline-variant flex flex-col gap-gutter-sm';

  let currentTags: string[] = Array.isArray(draft.tags) ? [...draft.tags] : [];

  // Build deduplicated ordered pool of all real site tags + any tags currently on this draft
  const tagMap = new Map<string, number>();
  for (const item of allTagStats) {
    const clean = String(item.tag || '').replace(/^#+/, '').trim();
    if (clean) tagMap.set(clean, item.count || 0);
  }
  for (const t of currentTags) {
    const clean = String(t || '').replace(/^#+/, '').trim();
    if (clean && !tagMap.has(clean)) tagMap.set(clean, 0);
  }
  const allTagsList: StudioTagStat[] = Array.from(tagMap.entries()).map(([tag, count]) => ({
    tag,
    count,
  }));

  const ALL_TAG_SELECTED_CLS =
    'px-gutter-sm py-0.5 rounded border border-primary/30 bg-secondary-container font-body text-label-md text-primary transition-colors';
  const ALL_TAG_IDLE_CLS =
    'px-gutter-sm py-0.5 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:border-primary hover:text-primary transition-colors';

  const makeSelectedChipEl = (tag: string): HTMLSpanElement => {
    const chip = document.createElement('span');
    chip.dataset.chipTag = tag;
    chip.className =
      'inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded bg-surface-container-low border border-outline-variant font-body text-label-md text-primary';
    const txt = document.createElement('span');
    txt.textContent = `#${tag}`;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.setAttribute('aria-label', `移除标签 ${tag}`);
    rm.className = 'text-on-surface-variant hover:text-accent leading-none';
    rm.textContent = '×';
    rm.addEventListener('click', () => commitTags(currentTags.filter((t) => t !== tag)));
    chip.append(txt, rm);
    return chip;
  };

  function syncTagEditorDomInPlace() {
    // 1. Incrementally remove deleted chips & insert newly added chips so AutoAnimate animates smoothly
    const existingChips = new Map<string, HTMLElement>();
    tagsWrap.querySelectorAll<HTMLElement>('[data-chip-tag]').forEach((el) => {
      const tg = el.dataset.chipTag || '';
      if (!currentTags.includes(tg)) {
        el.remove();
      } else {
        existingChips.set(tg, el);
      }
    });
    for (const tag of currentTags) {
      if (!existingChips.has(tag)) {
        tagsWrap.insertBefore(makeSelectedChipEl(tag), inputBox);
      }
    }
    // 2. Sync selected state across all 「所有」 pool buttons
    section.querySelectorAll<HTMLButtonElement>('[data-pool-tag]').forEach((btn) => {
      const tg = btn.dataset.poolTag || '';
      btn.className = currentTags.includes(tg) ? ALL_TAG_SELECTED_CLS : ALL_TAG_IDLE_CLS;
    });
    addInput.value = '';
    closeAutocomplete();
  }

  function commitTags(nextTags: string[]) {
    const deduped = Array.from(
      new Set(nextTags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean))
    ).slice(0, 8);
    currentTags = deduped;
    draft.tags = deduped;
    if (draft.rawMarkdownFile) {
      draft.rawMarkdownFile = syncTagsIntoMarkdownFrontmatter(draft.rawMarkdownFile, deduped);
      if (sourceEditor) sourceEditor.value = draft.rawMarkdownFile;
    }
    syncTagEditorDomInPlace();
    onUpdated();
  }

  /* ==================== Row 1: Selected Tags + Autocomplete Input ==================== */
  const topRow = document.createElement('div');
  topRow.className = 'flex items-start gap-gutter-sm';

  const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
  const tl = (cn: string, tw: string, en: string) => (loc === 'en' ? en : loc === 'zh-TW' ? tw : cn);
  const titleLabel = document.createElement('span');
  titleLabel.className = 'font-body text-label-md text-on-surface-variant shrink-0 pt-1 w-12';
  titleLabel.textContent = tl('标签', '標籤', 'Tags');
  topRow.appendChild(titleLabel);

  const tagsWrap = document.createElement('div');
  tagsWrap.className = 'flex-1 flex flex-wrap items-center gap-1.5';
  enableGentleAutoAnimate(tagsWrap, 180);

  currentTags.forEach((tag) => {
    tagsWrap.appendChild(makeSelectedChipEl(tag));
  });

  // Input + Upward Autocomplete Popover
  const inputBox = document.createElement('div');
  inputBox.className = 'relative';

  const addInput = document.createElement('input');
  addInput.type = 'text';
  addInput.placeholder = tl('+ 添加标签', '+ 新增標籤', '+ Add tag');
  addInput.autocomplete = 'off';
  addInput.maxLength = 16;
  addInput.className =
    'h-7 w-24 px-gutter-sm rounded bg-surface-container-lowest border border-outline-variant font-body text-label-md text-on-surface placeholder:text-on-surface-variant placeholder:opacity-60 focus:outline-none focus:ring-0 focus:border-primary';

  const acPopover = document.createElement('div');
  acPopover.hidden = true;
  acPopover.setAttribute('role', 'listbox');
  acPopover.setAttribute('aria-label', '标签联想建议');
  acPopover.className =
    'app-popover-origin-bottom absolute left-0 bottom-full mb-1 w-[200px] z-20 bg-surface border border-outline-variant rounded-md shadow-sm overflow-hidden';

  let acOptions: Array<{ tag: string; isCreate?: boolean }> = [];
  let acActiveIdx = 0;

  function closeAutocomplete() {
    acPopover.hidden = true;
    acOptions = [];
    acActiveIdx = 0;
  }

  function renderAutocomplete() {
    const raw = addInput.value.replace(/^#+/, '').replace(/,/g, '').trim();
    if (!raw) {
      closeAutocomplete();
      return;
    }
    const lowerQ = raw.toLowerCase();
    const matched = allTagsList
      .filter((item) => item.tag.toLowerCase().includes(lowerQ) && !currentTags.includes(item.tag))
      .sort((a, b) => {
        const aStarts = a.tag.toLowerCase().startsWith(lowerQ) ? 0 : 1;
        const bStarts = b.tag.toLowerCase().startsWith(lowerQ) ? 0 : 1;
        return aStarts - bStarts || b.count - a.count;
      })
      .slice(0, 6);

    const exactExists =
      allTagsList.some((item) => item.tag.toLowerCase() === lowerQ) ||
      currentTags.some((t) => t.toLowerCase() === lowerQ);

    acOptions = matched.map((m) => ({ tag: m.tag }));
    if (!exactExists) acOptions.push({ tag: raw, isCreate: true });
    if (acOptions.length === 0) {
      closeAutocomplete();
      return;
    }
    if (acActiveIdx >= acOptions.length) acActiveIdx = 0;

    acPopover.replaceChildren();
    if (matched.length > 0) {
      const listDiv = document.createElement('div');
      listDiv.className = 'flex flex-col py-0.5';
      matched.forEach((item, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', idx === acActiveIdx ? 'true' : 'false');
        btn.className = `w-full px-gutter-sm py-1.5 flex items-center justify-between gap-gutter-sm text-left transition-colors ${
          idx === acActiveIdx ? 'bg-surface-container-low' : 'hover:bg-surface-container-low'
        }`;
        btn.innerHTML = `<span class="font-body text-label-md text-on-surface truncate">${highlightMatchHtml(item.tag, raw)}</span><span class="font-mono text-[11px] text-on-surface-variant tabular-nums shrink-0">${item.count} 篇</span>`;
        btn.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          commitTags([...currentTags, item.tag]);
        });
        listDiv.appendChild(btn);
      });
      acPopover.appendChild(listDiv);
    }

    if (!exactExists) {
      const createIdx = matched.length;
      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.setAttribute('role', 'option');
      createBtn.setAttribute('aria-selected', createIdx === acActiveIdx ? 'true' : 'false');
      createBtn.className = `w-full px-gutter-sm py-1.5 ${
        matched.length > 0 ? 'border-t border-outline-variant ' : ''
      }text-left font-body text-[12px] text-on-surface-variant hover:text-primary transition-colors ${
        createIdx === acActiveIdx ? 'bg-surface-container-low text-primary' : 'hover:bg-surface-container-low'
      }`;
      createBtn.textContent = `+ 新建标签「#${raw}」`;
      createBtn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        commitTags([...currentTags, raw]);
      });
      acPopover.appendChild(createBtn);
    }
    acPopover.hidden = false;
  }

  addInput.addEventListener('input', () => {
    acActiveIdx = 0;
    renderAutocomplete();
  });

  addInput.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (!acPopover.hidden && acOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        acActiveIdx = (acActiveIdx + 1) % acOptions.length;
        renderAutocomplete();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        acActiveIdx = (acActiveIdx - 1 + acOptions.length) % acOptions.length;
        renderAutocomplete();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAutocomplete();
        return;
      }
    }
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (!acPopover.hidden && acOptions[acActiveIdx]) {
        commitTags([...currentTags, acOptions[acActiveIdx].tag]);
        return;
      }
      const val = addInput.value.replace(/^#+/, '').replace(/,/g, '').trim();
      if (val) commitTags([...currentTags, val]);
    }
  });

  addInput.addEventListener('blur', () => {
    window.setTimeout(closeAutocomplete, 120);
  });

  inputBox.append(addInput, acPopover);
  tagsWrap.appendChild(inputBox);
  topRow.appendChild(tagsWrap);
  section.appendChild(topRow);

  /* ==================== Row 2: 「所有」Tags (Max 2 Rows + In-Place Floating Overlay) ==================== */
  if (allTagsList.length > 0) {
    const allRow = document.createElement('div');
    allRow.className = 'flex items-start gap-gutter-sm';

    const hint = document.createElement('span');
    hint.className = 'font-body text-label-md text-on-surface-variant opacity-70 shrink-0 pt-0.5 w-12';
    hint.textContent = tl('所有', '所有', 'All');
    allRow.appendChild(hint);

    const anchorWrap = document.createElement('div');
    anchorWrap.className = 'relative flex-1 min-w-0';

    const collapsedGrid = document.createElement('div');
    collapsedGrid.className = 'flex flex-wrap items-center gap-1.5';

    const makeTagBtn = (tag: string) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.poolTag = tag;
      btn.className = currentTags.includes(tag) ? ALL_TAG_SELECTED_CLS : ALL_TAG_IDLE_CLS;
      btn.textContent = `#${tag}`;
      btn.addEventListener('click', () => {
        if (currentTags.includes(tag)) commitTags(currentTags.filter((t) => t !== tag));
        else commitTags([...currentTags, tag]);
      });
      return btn;
    };

    const tagButtons = allTagsList.map((item) => makeTagBtn(item.tag));
    tagButtons.forEach((btn) => collapsedGrid.appendChild(btn));

    // In-place floating expanded panel: top-aligned with 「所有」, expands smoothly downward
    const expandedOverlay = document.createElement('div');
    expandedOverlay.hidden = true;
    expandedOverlay.className =
      'absolute top-0 inset-x-0 z-20 p-2.5 bg-surface border border-outline-variant rounded-md shadow-sm flex flex-wrap items-center gap-1.5 max-h-[220px] overflow-y-auto';

    allTagsList.forEach((item) => expandedOverlay.appendChild(makeTagBtn(item.tag)));
    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className =
      'px-gutter-sm py-0.5 rounded border border-dashed border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:border-primary hover:text-primary transition-colors';
    collapseBtn.textContent = '收起 ▴';
    collapseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      expandedOverlay.hidden = true;
    });
    expandedOverlay.appendChild(collapseBtn);

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.hidden = true;
    moreBtn.className =
      'px-gutter-sm py-0.5 rounded border border-dashed border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:border-primary hover:text-primary transition-colors';
    moreBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      expandedOverlay.hidden = false;
    });

    anchorWrap.append(collapsedGrid, expandedOverlay);
    allRow.appendChild(anchorWrap);
    section.appendChild(allRow);

    // Measure real 2-row fit after layout so row 2 is packed full before placing 「更多 (N) ▾」
    window.requestAnimationFrame(() => {
      if (!collapsedGrid.isConnected || tagButtons.length === 0) return;
      const rowTops: number[] = [];
      const rowOfBtn = (el: HTMLElement) => {
        const top = el.offsetTop;
        let idx = rowTops.findIndex((t) => Math.abs(t - top) <= 4);
        if (idx < 0) {
          rowTops.push(top);
          rowTops.sort((a, b) => a - b);
          idx = rowTops.findIndex((t) => Math.abs(t - top) <= 4);
        }
        return idx;
      };

      const rows = tagButtons.map((b) => rowOfBtn(b));
      if (rowTops.length <= 2) return;

      // Hide everything past row 2 first, then append moreBtn and pop from row 2 until moreBtn sits on row 2
      let visibleCount = rows.findIndex((r) => r >= 2);
      if (visibleCount < 0) visibleCount = tagButtons.length;
      for (let i = visibleCount; i < tagButtons.length; i++) {
        tagButtons[i].hidden = true;
      }

      moreBtn.hidden = false;
      moreBtn.textContent = `更多 (${tagButtons.length - visibleCount}) ▾`;
      collapsedGrid.appendChild(moreBtn);

      const maxAllowedTop = rowTops[1] + 4;
      while (visibleCount > 1 && moreBtn.offsetTop > maxAllowedTop) {
        visibleCount -= 1;
        tagButtons[visibleCount].hidden = true;
        moreBtn.textContent = `更多 (${tagButtons.length - visibleCount}) ▾`;
      }
    });

    const onOutsideClick = (ev: MouseEvent) => {
      if (!section.isConnected) {
        document.removeEventListener('click', onOutsideClick);
        return;
      }
      if (!expandedOverlay.hidden && !anchorWrap.contains(ev.target as Node)) {
        expandedOverlay.hidden = true;
      }
    };
    document.addEventListener('click', onOutsideClick);
  }

  return section;
}
