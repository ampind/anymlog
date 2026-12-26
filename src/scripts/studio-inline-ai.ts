import { editableDomToMarkdown, markdownToEditableHtml } from './studio-selection-toolbar';

export interface InlineAiRequestContext {
  editableEl: HTMLElement;
  range: Range;
  selectedText: string;
  beforeText: string;
  afterText: string;
  anchorRect: DOMRect;
  onChange: ((nextMd: string) => void) | null;
}

const PRESETS: Array<{ id: string; label: string }> = [
  { id: 'polish', label: '润色去AI味' },
  { id: 'formal', label: '口语转书面' },
  { id: 'concise', label: '精简凝练' },
  { id: 'expand', label: '展开细写' },
];

let popoverEl: HTMLDivElement | null = null;
let activeCtx: InlineAiRequestContext | null = null;
let activeAbort: AbortController | null = null;
let streamedResult = '';
let initializedDocListeners = false;

const AI_HIGHLIGHT_NAME = 'studio-ai-pending';

function setPendingSelectionHighlight(range: Range | null): void {
  const cssObj = (window as any).CSS;
  const HighlightCtor = (window as any).Highlight;
  if (!cssObj?.highlights || typeof HighlightCtor !== 'function') return;
  if (!range) {
    cssObj.highlights.delete(AI_HIGHLIGHT_NAME);
    return;
  }
  try {
    cssObj.highlights.set(AI_HIGHLIGHT_NAME, new HighlightCtor(range.cloneRange()));
  } catch (err) {
    void err;
  }
}

export function closeInlineAiPopover(): void {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  setPendingSelectionHighlight(null);
  activeCtx = null;
  streamedResult = '';
  if (popoverEl) {
    popoverEl.hidden = true;
  }
}

function positionPopover(el: HTMLDivElement, anchorRect: DOMRect): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(380, vw - 20);
  el.style.width = `${width}px`;
  el.hidden = false;

  const rect = el.getBoundingClientRect();
  const gap = 10;
  let top = anchorRect.bottom + gap;
  if (top + rect.height > vh - 12 && anchorRect.top - rect.height - gap > 12) {
    top = anchorRect.top - rect.height - gap;
  } else {
    top = Math.max(12, Math.min(vh - rect.height - 12, top));
  }
  let left = anchorRect.left + anchorRect.width / 2 - width / 2;
  left = Math.max(10, Math.min(vw - width - 10, left));

  el.style.top = `${Math.round(top)}px`;
  el.style.left = `${Math.round(left)}px`;
}

function applyResultToSelection(mode: 'replace' | 'insert-below'): void {
  if (!activeCtx || !streamedResult.trim()) return;
  const { editableEl, range, onChange } = activeCtx;
  const text = streamedResult.trim();

  if (!document.contains(editableEl) || !editableEl.contains(range.commonAncestorContainer)) {
    closeInlineAiPopover();
    return;
  }

  const tpl = document.createElement('template');
  tpl.innerHTML = markdownToEditableHtml(mode === 'insert-below' ? `\n\n${text}` : text);
  const frag = tpl.content;
  const firstNode = frag.firstChild;
  const lastNode = frag.lastChild;

  const workRange = range.cloneRange();
  if (mode === 'insert-below') {
    workRange.collapse(false);
    workRange.insertNode(frag);
  } else {
    workRange.deleteContents();
    workRange.insertNode(frag);
  }

  editableEl.normalize();
  if (firstNode && lastNode && document.contains(firstNode) && document.contains(lastNode)) {
    const sel = window.getSelection();
    if (sel) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(firstNode);
      nextRange.setEndAfter(lastNode);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
  }

  const nextMd = editableDomToMarkdown(editableEl);
  onChange?.(nextMd);
  closeInlineAiPopover();
}

function ensurePopover(): HTMLDivElement {
  if (popoverEl) return popoverEl;

  const el = document.createElement('div');
  el.id = 'studio-inline-ai-popover';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '划词 AI 局部改写');
  el.className =
    'fixed z-[95] rounded-md border border-outline-variant bg-surface text-on-surface shadow-lg p-3 flex flex-col gap-2.5';

  const presetsHtml = PRESETS.map(
    (p) =>
      `<button type="button" data-ai-preset="${p.id}" class="px-2 py-1 rounded border border-outline-variant bg-surface-container-lowest hover:border-primary hover:text-primary font-body text-[12px] text-on-surface-variant transition-colors">${p.label}</button>`
  ).join('');

  el.innerHTML = `
    <div class="flex items-center justify-between gap-2">
      <span class="font-body text-[12px] font-medium text-primary flex items-center gap-1">
        <span class="material-symbols-outlined text-[15px]" aria-hidden="true">auto_awesome</span>
        <span>AI 局部改写</span>
      </span>
      <button type="button" data-ai-close class="text-on-surface-variant hover:text-on-surface text-[12px] px-1">关闭</button>
    </div>
    <div class="flex flex-wrap gap-1.5" data-ai-presets>${presetsHtml}</div>
    <form data-ai-form class="flex items-center gap-1.5">
      <input
        type="text"
        data-ai-input
        placeholder="输入改写要求，如：语气更克制 / 拆成短句…"
        class="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-outline-variant bg-surface-container-lowest font-body text-[13px] text-on-surface focus:outline-none focus:border-primary"
      />
      <button
        type="submit"
        data-ai-submit
        class="shrink-0 px-3 py-1.5 rounded bg-primary text-on-primary font-body text-[12px] hover:opacity-90 transition-opacity"
      >改写</button>
    </form>
    <div data-ai-preview-wrap hidden class="rounded border border-outline-variant/70 bg-surface-container-low overflow-hidden">
      <div class="px-2.5 py-1.5 border-b border-outline-variant/50 flex items-center justify-between gap-2 font-body text-[11px] text-on-surface-variant">
        <span data-ai-status>改写建议 · 生成中…</span>
        <span data-ai-char-count class="font-mono tabular-nums">0 字</span>
      </div>
      <div
        data-ai-preview
        class="max-h-44 overflow-y-auto p-2.5 font-body text-[13px] leading-relaxed text-on-surface whitespace-pre-wrap"
      ></div>
    </div>
    <div data-ai-error hidden class="font-body text-[12px] text-accent"></div>
    <div data-ai-actions hidden class="flex items-center justify-end gap-1.5 pt-0.5">
      <button type="button" data-ai-discard class="px-2.5 py-1 rounded border border-outline-variant text-[12px] text-on-surface-variant hover:text-on-surface">放弃</button>
      <button type="button" data-ai-insert class="px-2.5 py-1 rounded border border-outline-variant text-[12px] text-on-surface hover:border-primary hover:text-primary">插在下方</button>
      <button type="button" data-ai-replace class="px-3 py-1 rounded bg-primary text-on-primary text-[12px] font-medium hover:opacity-90">替换选区</button>
    </div>
  `;

  const inputEl = el.querySelector<HTMLInputElement>('[data-ai-input]');
  const submitBtn = el.querySelector<HTMLButtonElement>('[data-ai-submit]');
  const statusEl = el.querySelector<HTMLElement>('[data-ai-status]');
  const charCountEl = el.querySelector<HTMLElement>('[data-ai-char-count]');
  const previewWrapEl = el.querySelector<HTMLElement>('[data-ai-preview-wrap]');
  const previewEl = el.querySelector<HTMLElement>('[data-ai-preview]');
  const errorEl = el.querySelector<HTMLElement>('[data-ai-error]');
  const actionsEl = el.querySelector<HTMLElement>('[data-ai-actions]');

  function syncPresetHighlight(activePreset?: string) {
    el.querySelectorAll<HTMLButtonElement>('[data-ai-preset]').forEach((btn) => {
      const active = Boolean(activePreset && btn.dataset.aiPreset === activePreset);
      btn.className = active
        ? 'px-2 py-1 rounded border border-primary bg-primary/10 font-body text-[12px] font-medium text-primary transition-colors'
        : 'px-2 py-1 rounded border border-outline-variant bg-surface-container-lowest hover:border-primary hover:text-primary font-body text-[12px] text-on-surface-variant transition-colors';
    });
  }

  async function runInlineRequest(opts: { preset?: string; instruction?: string }) {
    if (!activeCtx) return;
    if (activeAbort) activeAbort.abort();
    const abort = new AbortController();
    activeAbort = abort;
    streamedResult = '';
    syncPresetHighlight(opts.preset);

    if (errorEl) errorEl.hidden = true;
    if (previewWrapEl) previewWrapEl.hidden = false;
    if (statusEl) statusEl.textContent = '改写建议 · 正在生成…';
    if (charCountEl) charCountEl.textContent = '0 字';
    if (previewEl) previewEl.textContent = '';
    if (actionsEl) actionsEl.hidden = true;
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await fetch('/api/studio/agent/inline-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abort.signal,
        body: JSON.stringify({
          selectedText: activeCtx.selectedText,
          beforeText: activeCtx.beforeText,
          afterText: activeCtx.afterText,
          preset: opts.preset,
          instruction: opts.instruction,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({ error: '请求失败' }));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let streamError = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const block of blocks) {
          const eventMatch = block.match(/^event:\s*(.+)$/m);
          const dataMatch = block.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const ev = eventMatch[1].trim();
          let payload: any = null;
          try {
            payload = JSON.parse(dataMatch[1]);
          } catch (parseErr) {
            void parseErr;
          }
          if (ev === 'delta' && payload?.text) {
            streamedResult += payload.text;
            if (previewEl) {
              previewEl.textContent = streamedResult;
              previewEl.scrollTop = previewEl.scrollHeight;
            }
            if (charCountEl) charCountEl.textContent = `${streamedResult.trim().length} 字`;
          } else if (ev === 'done' && payload?.text) {
            streamedResult = payload.text;
            if (previewEl) previewEl.textContent = streamedResult;
            if (charCountEl) charCountEl.textContent = `${streamedResult.trim().length} 字`;
          } else if (ev === 'error') {
            streamError = payload?.error || '改写失败';
          }
        }
      }

      if (streamError) throw new Error(streamError);
      if (!streamedResult.trim()) throw new Error('未返回改写结果，请重试');

      if (statusEl) statusEl.textContent = '改写建议 · 已完成';
      if (actionsEl) actionsEl.hidden = false;
      if (activeCtx) positionPopover(el, activeCtx.anchorRect);
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError') return;
      if (errorEl) {
        errorEl.hidden = false;
        errorEl.textContent = (err as Error)?.message || '改写请求失败';
      }
      if (previewWrapEl && !streamedResult) previewWrapEl.hidden = true;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (activeAbort === abort) activeAbort = null;
    }
  }

  el.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    const presetBtn = target?.closest<HTMLButtonElement>('[data-ai-preset]');
    if (presetBtn) {
      void runInlineRequest({ preset: presetBtn.dataset.aiPreset });
      return;
    }
    if (target?.closest('[data-ai-close]') || target?.closest('[data-ai-discard]')) {
      closeInlineAiPopover();
      return;
    }
    if (target?.closest('[data-ai-replace]')) {
      applyResultToSelection('replace');
      return;
    }
    if (target?.closest('[data-ai-insert]')) {
      applyResultToSelection('insert-below');
    }
  });

  el.querySelector('[data-ai-form]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const instruction = (inputEl?.value || '').trim();
    if (!instruction) return;
    void runInlineRequest({ instruction });
  });

  if (!initializedDocListeners) {
    initializedDocListeners = true;
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && popoverEl && !popoverEl.hidden) {
        closeInlineAiPopover();
      }
    });
    document.addEventListener('mousedown', (e) => {
      if (!popoverEl || popoverEl.hidden) return;
      const target = e.target as Node | null;
      if (target && !popoverEl.contains(target)) {
        closeInlineAiPopover();
      }
    });
  }

  document.body.appendChild(el);
  popoverEl = el;
  return el;
}

export function openInlineAiPopover(ctx: InlineAiRequestContext): void {
  const savedRange = ctx.range.cloneRange();
  activeCtx = { ...ctx, range: savedRange };
  streamedResult = '';
  setPendingSelectionHighlight(savedRange);
  const el = ensurePopover();

  const inputEl = el.querySelector<HTMLInputElement>('[data-ai-input]');
  const previewWrapEl = el.querySelector<HTMLElement>('[data-ai-preview-wrap]');
  const previewEl = el.querySelector<HTMLElement>('[data-ai-preview]');
  const errorEl = el.querySelector<HTMLElement>('[data-ai-error]');
  const actionsEl = el.querySelector<HTMLElement>('[data-ai-actions]');

  el.querySelectorAll<HTMLButtonElement>('[data-ai-preset]').forEach((btn) => {
    btn.className =
      'px-2 py-1 rounded border border-outline-variant bg-surface-container-lowest hover:border-primary hover:text-primary font-body text-[12px] text-on-surface-variant transition-colors';
  });
  if (inputEl) inputEl.value = '';
  if (errorEl) errorEl.hidden = true;
  if (previewWrapEl) previewWrapEl.hidden = true;
  if (previewEl) previewEl.textContent = '';
  if (actionsEl) actionsEl.hidden = true;

  positionPopover(el, ctx.anchorRect);
  window.requestAnimationFrame(() => inputEl?.focus());
}
