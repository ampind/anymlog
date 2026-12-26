/**
 * Floating inline-format selection toolbar for Studio draft & post visual editors.
 * Supports 高亮 (==...==), 加粗 (**...**), 下划线 (++...++), conditional 清除样式, and AI 局部改写.
 */
import { openInlineAiPopover } from './studio-inline-ai';
import { proseDomToMarkdown, renderClientProseMarkdown } from './studio-prose-markdown';

const FORMAT_TAGS = new Set(['MARK', 'STRONG', 'B', 'U']);

/**
 * Renders full 24-tag Markdown prose HTML for Studio visual preview & edit drawers.
 */
export function markdownToEditableHtml(md: string): string {
  return renderClientProseMarkdown(md);
}

/**
 * Serializes a 24-tag prose contentEditable DOM tree back to clean Markdown without losing syntax.
 */
export function editableDomToMarkdown(root: HTMLElement): string {
  return proseDomToMarkdown(root);
}

type FormatAction = 'highlight' | 'bold' | 'underline' | 'clear' | 'ai-rewrite';

function findFormatAncestors(node: Node | null, stopAt: HTMLElement): HTMLElement[] {
  const result: HTMLElement[] = [];
  let cur: Node | null = node;
  while (cur && cur !== stopAt) {
    if (cur.nodeType === Node.ELEMENT_NODE && FORMAT_TAGS.has((cur as HTMLElement).tagName)) {
      result.push(cur as HTMLElement);
    }
    cur = cur.parentNode;
  }
  return result;
}

function rangeHasTagSet(root: HTMLElement, range: Range, tags: Set<string>): boolean {
  const checkAncestors = (node: Node | null): boolean => {
    let cur: Node | null = node;
    while (cur && cur !== root) {
      if (cur.nodeType === Node.ELEMENT_NODE && tags.has((cur as HTMLElement).tagName)) {
        return true;
      }
      cur = cur.parentNode;
    }
    return false;
  };
  if (checkAncestors(range.startContainer) || checkAncestors(range.endContainer) || checkAncestors(range.commonAncestorContainer)) {
    return true;
  }
  const frag = range.cloneContents();
  return Boolean(frag.querySelector(Array.from(tags).join(',').toLowerCase()));
}

function unwrapTagsInNode(container: DocumentFragment | HTMLElement, tags: Set<string>): void {
  const targets = Array.from(container.querySelectorAll(Array.from(tags).join(',').toLowerCase()));
  for (const el of targets) {
    const parent = el.parentNode;
    if (!parent) continue;
    while (el.firstChild) {
      parent.insertBefore(el.firstChild, el);
    }
    parent.removeChild(el);
  }
}

/**
 * Splits any ancestor matching `tagsToSplit` at the exact start/end boundaries of `range`
 * so partial selections inside styled text can be cleared or restyled without losing surrounding style.
 */
function splitFormattingAncestorsAtRange(
  root: HTMLElement,
  range: Range,
  tagsToSplit: Set<string>
): Range {
  const getOutermostMatching = (node: Node): HTMLElement | null => {
    let outermost: HTMLElement | null = null;
    let cur: Node | null = node;
    while (cur && cur !== root) {
      if (cur.nodeType === Node.ELEMENT_NODE && tagsToSplit.has((cur as HTMLElement).tagName)) {
        outermost = cur as HTMLElement;
      }
      cur = cur.parentNode;
    }
    return outermost;
  };

  // Split at end boundary first so start offsets remain valid
  const endOuter = getOutermostMatching(range.endContainer);
  if (endOuter && endOuter.parentNode) {
    const afterRange = document.createRange();
    afterRange.setStart(range.endContainer, range.endOffset);
    afterRange.setEndAfter(endOuter);
    const afterFrag = afterRange.extractContents();
    if (afterFrag.textContent && afterFrag.textContent.length > 0) {
      endOuter.parentNode.insertBefore(afterFrag, endOuter.nextSibling);
    }
  }

  const startOuter = getOutermostMatching(range.startContainer);
  if (startOuter && startOuter.parentNode) {
    const beforeRange = document.createRange();
    beforeRange.setStartBefore(startOuter);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const beforeFrag = beforeRange.extractContents();
    if (beforeFrag.textContent && beforeFrag.textContent.length > 0) {
      startOuter.parentNode.insertBefore(beforeFrag, startOuter);
    }
  }

  // If the entire remaining content of an outermost matching ancestor is now selected,
  // expand the range to include that ancestor itself so extractContents() removes its shell too.
  const commonOuter = getOutermostMatching(range.commonAncestorContainer);
  if (commonOuter && commonOuter.parentNode) {
    range.selectNode(commonOuter);
  }

  return range;
}

function createWrapperEl(action: Exclude<FormatAction, 'clear'>): HTMLElement {
  if (action === 'highlight') {
    const el = document.createElement('mark');
    el.className = 'prose-mark';
    return el;
  }
  if (action === 'underline') {
    const el = document.createElement('u');
    el.className = 'prose-underline';
    return el;
  }
  return document.createElement('strong');
}

function getActionTagSet(action: FormatAction): Set<string> {
  if (action === 'highlight') return new Set(['MARK']);
  if (action === 'underline') return new Set(['U']);
  if (action === 'bold') return new Set(['STRONG', 'B']);
  return FORMAT_TAGS;
}

// Singleton floating toolbar state
let toolbarEl: HTMLElement | null = null;
let btnClearEl: HTMLButtonElement | null = null;
let activeEditableEl: HTMLElement | null = null;
let activeOnChange: ((md: string) => void) | null = null;
let initializedGlobalListeners = false;

function hideToolbar() {
  if (toolbarEl) toolbarEl.hidden = true;
}

function ensureToolbar(): HTMLElement {
  if (toolbarEl) return toolbarEl;

  const el = document.createElement('div');
  el.id = 'studio-selection-format-toolbar';
  el.hidden = true;
  el.setAttribute('role', 'toolbar');
  el.setAttribute('aria-label', '文本格式工具栏');
  el.className = 'studio-sel-toolbar';

  el.innerHTML = `
    <button type="button" data-fmt="highlight" aria-pressed="false" class="studio-sel-btn">
      <span class="studio-sel-glyph-hl" aria-hidden="true">高</span>
      <span>高亮</span>
    </button>
    <button type="button" data-fmt="bold" aria-pressed="false" class="studio-sel-btn">
      <span class="studio-sel-glyph-b" aria-hidden="true">B</span>
      <span>加粗</span>
    </button>
    <button type="button" data-fmt="underline" aria-pressed="false" class="studio-sel-btn">
      <span class="studio-sel-glyph-u" aria-hidden="true">U</span>
      <span>下划线</span>
    </button>
    <span data-fmt-sep hidden class="studio-sel-divider" aria-hidden="true"></span>
    <button type="button" data-fmt="clear" hidden class="studio-sel-btn studio-sel-btn-clear">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9.8 2.8L13.2 6.2L6.6 12.8H3.4L2.2 11.6L9.8 2.8Z"/>
        <path d="M6.4 6.2L9.8 9.6"/>
        <path d="M7.5 12.8H13.8"/>
      </svg>
      <span>清除样式</span>
    </button>
    <span class="studio-sel-divider" aria-hidden="true"></span>
    <button type="button" data-fmt="ai-rewrite" class="studio-sel-btn" style="color:#A9CFB9">
      <span class="material-symbols-outlined text-[14px]" aria-hidden="true">auto_awesome</span>
      <span>AI 改写</span>
    </button>
  `;

  // Prevent mousedown from collapsing the editor text selection
  el.addEventListener('mousedown', (e) => {
    e.preventDefault();
  });

  el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-fmt]');
    if (!btn || !activeEditableEl) return;
    const action = btn.dataset.fmt as FormatAction | undefined;
    if (!action) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      hideToolbar();
      return;
    }
    const range = sel.getRangeAt(0);
    if (!activeEditableEl.contains(range.commonAncestorContainer)) {
      hideToolbar();
      return;
    }

    if (action === 'ai-rewrite') {
      const selectedText = sel.toString().trim();
      if (!selectedText) {
        hideToolbar();
        return;
      }
      const beforeRange = document.createRange();
      beforeRange.selectNodeContents(activeEditableEl);
      beforeRange.setEnd(range.startContainer, range.startOffset);
      const afterRange = document.createRange();
      afterRange.selectNodeContents(activeEditableEl);
      afterRange.setStart(range.endContainer, range.endOffset);
      const anchorRect = range.getBoundingClientRect();
      const targetEl = activeEditableEl;
      const targetOnChange = activeOnChange;
      hideToolbar();
      openInlineAiPopover({
        editableEl: targetEl,
        range,
        selectedText,
        beforeText: beforeRange.toString().slice(-500),
        afterText: afterRange.toString().slice(0, 500),
        anchorRect,
        onChange: targetOnChange,
      });
      return;
    }

    const tags = getActionTagSet(action);
    splitFormattingAncestorsAtRange(activeEditableEl, range, tags);

    const extracted = range.extractContents();
    unwrapTagsInNode(extracted, tags);

    if (action === 'clear') {
      const markerRange = document.createRange();
      const firstChild = extracted.firstChild;
      const lastChild = extracted.lastChild;
      range.insertNode(extracted);
      if (firstChild && lastChild) {
        markerRange.setStartBefore(firstChild);
        markerRange.setEndAfter(lastChild);
        sel.removeAllRanges();
        sel.addRange(markerRange);
      }
    } else {
      const wrapper = createWrapperEl(action);
      wrapper.appendChild(extracted);
      range.insertNode(wrapper);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(wrapper);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }

    activeEditableEl.normalize();
    const nextMd = editableDomToMarkdown(activeEditableEl);
    activeOnChange?.(nextMd);
    updateToolbarPosition();
  });

  document.body.appendChild(el);
  toolbarEl = el;
  btnClearEl = el.querySelector<HTMLButtonElement>('button[data-fmt="clear"]');
  return el;
}

function updateToolbarPosition() {
  const tb = ensureToolbar();
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    hideToolbar();
    return;
  }
  const range = sel.getRangeAt(0);
  const selectedText = sel.toString();
  if (!selectedText || !selectedText.trim()) {
    hideToolbar();
    return;
  }

  const anchorNode = range.commonAncestorContainer;
  const anchorEl =
    anchorNode.nodeType === Node.ELEMENT_NODE ? (anchorNode as HTMLElement) : anchorNode.parentElement;
  const editable = anchorEl?.closest<HTMLElement>('.studio-rich-editable');
  if (!editable || !editable.isContentEditable) {
    hideToolbar();
    return;
  }

  activeEditableEl = editable;
  activeOnChange = (editable as any).__onRichMdChange || null;

  const hasHl = rangeHasTagSet(editable, range, new Set(['MARK']));
  const hasBold = rangeHasTagSet(editable, range, new Set(['STRONG', 'B']));
  const hasUl = rangeHasTagSet(editable, range, new Set(['U']));
  const hasAny = hasHl || hasBold || hasUl;

  const hlBtn = tb.querySelector<HTMLButtonElement>('button[data-fmt="highlight"]');
  const bBtn = tb.querySelector<HTMLButtonElement>('button[data-fmt="bold"]');
  const ulBtn = tb.querySelector<HTMLButtonElement>('button[data-fmt="underline"]');
  hlBtn?.classList.toggle('is-active-highlight', hasHl);
  hlBtn?.setAttribute('aria-pressed', hasHl ? 'true' : 'false');
  bBtn?.classList.toggle('is-active-bold', hasBold);
  bBtn?.setAttribute('aria-pressed', hasBold ? 'true' : 'false');
  ulBtn?.classList.toggle('is-active-underline', hasUl);
  ulBtn?.setAttribute('aria-pressed', hasUl ? 'true' : 'false');

  if (btnClearEl) {
    btnClearEl.hidden = !hasAny;
    const sepEl = tb.querySelector<HTMLElement>('[data-fmt-sep]');
    if (sepEl) sepEl.hidden = !hasAny;
  }

  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    hideToolbar();
    return;
  }

  tb.hidden = false;
  const tbRect = tb.getBoundingClientRect();
  const gap = 10;
  let placedBelow = false;
  let top = rect.top - tbRect.height - gap;
  if (top < 8) {
    top = rect.bottom + gap;
    placedBelow = true;
  }
  let left = rect.left + rect.width / 2 - tbRect.width / 2;
  left = Math.max(8, Math.min(window.innerWidth - tbRect.width - 8, left));

  tb.classList.toggle('is-below', placedBelow);
  tb.style.top = `${Math.round(top)}px`;
  tb.style.left = `${Math.round(left)}px`;
}

function ensureGlobalListeners() {
  if (initializedGlobalListeners) return;
  initializedGlobalListeners = true;

  document.addEventListener('selectionchange', () => {
    window.requestAnimationFrame(updateToolbarPosition);
  });
  document.addEventListener('scroll', hideToolbar, true);
  window.addEventListener('resize', hideToolbar, { passive: true });
}

export function attachRichMarkdownEditable(
  el: HTMLElement,
  initialMarkdown: string,
  onChange: (nextMd: string) => void
): void {
  ensureGlobalListeners();
  ensureToolbar();
  el.classList.remove('whitespace-pre-wrap');
  el.classList.add('studio-rich-editable', 'prose-sanctuary');
  el.innerHTML = markdownToEditableHtml(initialMarkdown);
  (el as any).__onRichMdChange = onChange;
}
