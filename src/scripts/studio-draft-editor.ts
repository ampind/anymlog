import {
  attachRichMarkdownEditable,
  editableDomToMarkdown,
} from './studio-selection-toolbar';
import { renderEditableMediaSection } from './studio-media-editor';

export interface DraftEditorPatchPayload {
  rawMarkdownFile?: string;
  title?: string;
  excerpt?: string;
  markdown?: string;
  tags?: string[];
  related?: string[];
  media?: any[];
  visibility?: 'public' | 'private';
}

export async function persistDraftPatch(
  sessionId: string,
  version: string,
  patch: DraftEditorPatchPayload
): Promise<{ ok: boolean; draft?: any; error?: string }> {
  if (!sessionId || !version) {
    return { ok: false, error: '缺少会话或草稿版本' };
  }
  try {
    const res = await fetch('/api/studio/agent/chat', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, version, ...patch }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || '草稿保存失败' };
    }
    return { ok: true, draft: data.draft };
  } catch (err: unknown) {
    return { ok: false, error: (err as Error)?.message || '网络异常' };
  }
}

export interface DraftEditorController {
  bindEditableField: (
    el: HTMLElement,
    draft: any,
    field: 'title' | 'markdown'
  ) => void;
  syncPrivateCheckbox: (draft: any) => void;
  scheduleStructuredSave: (draft: any) => void;
  flushAll: (rerenderVisualOnSource?: boolean) => Promise<boolean>;
  resetForDraft: () => void;
}

export function createDraftEditorController(opts: {
  sourceEditor: HTMLTextAreaElement | null;
  privateCheckbox: HTMLInputElement | null;
  feedbackEl: HTMLElement | null;
  getSessionId: () => string;
  getActiveDraft: () => any | null;
  onDraftSynced: (updatedDraft: any, rerenderVisual: boolean) => void;
}): DraftEditorController {
  let saveTimer: number | null = null;
  let sourceDirty = false;
  let structuredDirty = false;

  function setFeedback(text: string, isError = false) {
    if (!opts.feedbackEl) return;
    opts.feedbackEl.textContent = text;
    opts.feedbackEl.className = isError
      ? 'font-body text-body-sm text-accent'
      : 'font-body text-body-sm text-on-surface-variant';
  }

  function clearTimer() {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function syncPrivateCheckbox(draft: any) {
    if (!opts.privateCheckbox) return;
    opts.privateCheckbox.checked = draft?.visibility === 'private';
  }

  async function saveStructuredNow(draft: any, rerenderVisual = false): Promise<boolean> {
    clearTimer();
    structuredDirty = false;
    setFeedback('保存中…');
    const res = await persistDraftPatch(opts.getSessionId(), draft.version, {
      title: draft.title ?? '',
      excerpt: draft.excerpt ?? '',
      markdown: draft.markdown ?? '',
      tags: Array.isArray(draft.tags) ? draft.tags : ['日常'],
      related: Array.isArray(draft.related) ? draft.related : [],
      media: Array.isArray(draft.media) ? draft.media : [],
      visibility: draft.visibility === 'private' ? 'private' : 'public',
    });
    if (!res.ok || !res.draft) {
      setFeedback(res.error || '保存失败', true);
      return false;
    }
    Object.assign(draft, res.draft);
    if (opts.sourceEditor) {
      opts.sourceEditor.value = res.draft.rawMarkdownFile || '';
    }
    sourceDirty = false;
    syncPrivateCheckbox(draft);
    setFeedback(
      draft.visibility === 'private'
        ? `草稿 ${draft.version} · 已设为私密并自动保存`
        : `草稿 ${draft.version} · 已自动保存`
    );
    opts.onDraftSynced(draft, rerenderVisual);
    return true;
  }

  async function saveSourceNow(rerenderVisual = false): Promise<boolean> {
    clearTimer();
    const draft = opts.getActiveDraft();
    if (!draft || !opts.sourceEditor) return true;
    sourceDirty = false;
    setFeedback('同步源码中…');
    const res = await persistDraftPatch(opts.getSessionId(), draft.version, {
      rawMarkdownFile: opts.sourceEditor.value,
    });
    if (!res.ok || !res.draft) {
      setFeedback(res.error || '源码解析失败', true);
      return false;
    }
    Object.assign(draft, res.draft);
    syncPrivateCheckbox(draft);
    setFeedback(`草稿 ${draft.version} · 源码已同步`);
    opts.onDraftSynced(draft, rerenderVisual);
    return true;
  }

  function scheduleStructuredSave(draft: any) {
    structuredDirty = true;
    clearTimer();
    saveTimer = window.setTimeout(() => {
      void saveStructuredNow(draft, false);
    }, 550);
  }

  opts.sourceEditor?.addEventListener('input', () => {
    sourceDirty = true;
    clearTimer();
    saveTimer = window.setTimeout(() => {
      void saveSourceNow(true);
    }, 650);
  });

  opts.privateCheckbox?.addEventListener('change', () => {
    const draft = opts.getActiveDraft();
    if (!draft) return;
    draft.visibility = opts.privateCheckbox?.checked ? 'private' : 'public';
    void saveStructuredNow(draft, true);
  });

  function bindEditableField(el: HTMLElement, draft: any, field: 'title' | 'markdown') {
    el.contentEditable = 'true';
    el.spellcheck = false;
    el.title = '点击即可直接修改';
    el.classList.add(
      'cursor-text',
      'rounded-sm',
      'outline-none',
      'transition-colors',
      'hover:bg-surface-container-low/60',
      'focus:bg-surface-container-low/80'
    );

    if (field === 'title') {
      el.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          el.blur();
        }
      });
    } else {
      attachRichMarkdownEditable(el, draft.markdown || '', (nextMd) => {
        draft.markdown = nextMd;
        scheduleStructuredSave(draft);
      });
    }

    el.addEventListener('paste', (e) => {
      e.preventDefault();
      const plain = e.clipboardData?.getData('text/plain') || '';
      const clean = field === 'title' ? plain.replace(/[\r\n]+/g, ' ') : plain;
      document.execCommand('insertText', false, clean);
    });

    el.addEventListener('input', () => {
      if (field === 'title') {
        const rawText = (el.innerText || '').replace(/\r\n/g, '\n');
        draft.title = rawText.replace(/\n+/g, ' ').trim();
      } else {
        draft.markdown = editableDomToMarkdown(el);
      }
      scheduleStructuredSave(draft);
    });
  }

  async function flushAll(rerenderVisualOnSource = true): Promise<boolean> {
    clearTimer();
    const draft = opts.getActiveDraft();
    if (!draft) return true;
    if (sourceDirty) {
      return saveSourceNow(rerenderVisualOnSource);
    }
    if (structuredDirty) {
      return saveStructuredNow(draft, false);
    }
    return true;
  }

  return {
    bindEditableField,
    syncPrivateCheckbox,
    scheduleStructuredSave,
    flushAll,
    resetForDraft: () => {
      clearTimer();
      sourceDirty = false;
      structuredDirty = false;
    },
  };
}

export function appendDraftVisualMedia(
  wrapper: HTMLElement,
  draft: any,
  editableOpts?: {
    onMediaChanged: () => void;
    onStatus?: (msg: string, isError?: boolean) => void;
  }
): void {
  if (editableOpts) {
    renderEditableMediaSection({
      wrapper,
      item: draft,
      onMediaChanged: editableOpts.onMediaChanged,
      onStatus: editableOpts.onStatus,
    });
    return;
  }
  const images = (draft.media || []).filter((m: any) => m.type === 'image');
  const audio = (draft.media || []).find((m: any) => m.type === 'audio');
  const video = (draft.media || []).find((m: any) => m.type === 'video');

  if (audio) {
    const audioBox = document.createElement('div');
    audioBox.className =
      'p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm';
    audioBox.innerHTML = `<span class="font-body text-label-md text-primary">音频 · ${audio.title || draft.title || '语音记录'}</span><audio controls src="${audio.src}" class="h-8 max-w-[200px]"></audio>`;
    wrapper.appendChild(audioBox);
  }
  if (video) {
    const vid = document.createElement('video');
    vid.src = video.src;
    if (video.poster) vid.poster = video.poster;
    vid.controls = true;
    vid.className = 'w-full aspect-video object-cover rounded border border-outline-variant';
    wrapper.appendChild(vid);
  }
  if (images.length === 1) {
    const img = document.createElement('img');
    img.src = images[0].src;
    img.className =
      'btn-preview-attachment w-full h-auto max-h-80 object-contain rounded border border-outline-variant cursor-zoom-in';
    Object.assign(img.dataset, {
      attachmentSrc: images[0].src,
      attachmentName: images[0].name || '图片',
      attachmentExt: 'IMAGE',
      attachmentKind: 'image',
    });
    wrapper.appendChild(img);
  } else if (images.length > 1) {
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 gap-gutter-sm';
    images.slice(0, 4).forEach((im: any) => {
      const img = document.createElement('img');
      img.src = im.src;
      img.className =
        'btn-preview-attachment w-full aspect-[4/3] object-cover rounded border border-outline-variant cursor-zoom-in';
      Object.assign(img.dataset, {
        attachmentSrc: im.src,
        attachmentName: im.name || '图片',
        attachmentExt: 'IMAGE',
        attachmentKind: 'image',
      });
      grid.appendChild(img);
    });
    wrapper.appendChild(grid);
  }
}

export function renderDraftRelatedRow(opts: {
  draft: any;
  resolvePostTitle: (slug: string) => string;
  onRemoveSlug: (slug: string) => void;
}): HTMLElement | null {
  const related: string[] = Array.isArray(opts.draft?.related) ? opts.draft.related : [];
  if (related.length === 0) return null;

  const row = document.createElement('div');
  row.className = 'pt-gutter-sm border-t border-outline-variant/60 flex items-start gap-gutter-sm';

  const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
  const dl = (cn: string, tw: string, en: string) => (loc === 'en' ? en : loc === 'zh-TW' ? tw : cn);
  const label = document.createElement('span');
  label.className = 'font-body text-label-md text-on-surface-variant shrink-0 pt-1 w-12';
  label.textContent = dl('关联', '關聯', 'Related');
  row.appendChild(label);

  const chips = document.createElement('div');
  chips.className = 'flex-1 flex flex-wrap items-center gap-1.5';

  related.forEach((slug) => {
    const pill = document.createElement('span');
    pill.className =
      'inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded border border-outline-variant bg-surface-container-low font-body text-label-md text-on-surface';
    const text = document.createElement('span');
    text.className = 'max-w-[180px] truncate';
    text.textContent = opts.resolvePostTitle(slug);
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className =
      'text-on-surface-variant hover:text-accent transition-colors leading-none';
    delBtn.setAttribute('aria-label', `移除关联阅读 ${slug}`);
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => opts.onRemoveSlug(slug));
    pill.append(text, delBtn);
    chips.appendChild(pill);
  });

  row.appendChild(chips);
  return row;
}

export const DRAWER_TAB_ACTIVE_CLS =
  'px-3 py-1.5 rounded-none bg-primary text-surface font-body text-label-md font-medium whitespace-nowrap text-center transition-colors';
export const DRAWER_TAB_IDLE_CLS =
  'px-3 py-1.5 rounded-none bg-surface-container-lowest text-on-surface-variant hover:text-primary font-body text-label-md whitespace-nowrap text-center transition-colors';

export function createDrawerTitleSection(opts: {
  title: string;
  isLongArticle: boolean;
  skillLabel?: string;
  bindEditable: (el: HTMLElement) => void;
}): HTMLElement {
  const section = document.createElement('div');
  section.className = 'pb-3 border-b border-outline-variant/50 flex flex-col gap-1';

  const hintRow = document.createElement('div');
  hintRow.className = 'flex items-center justify-between gap-gutter-sm';
  const hint = document.createElement('span');
  hint.className = opts.isLongArticle
    ? 'font-body text-label-md text-primary'
    : 'font-body text-[11px] leading-none text-on-surface-variant/85';
  const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
  const dl = (cn: string, tw: string, en: string) => (loc === 'en' ? en : loc === 'zh-TW' ? tw : cn);
  hint.textContent = opts.isLongArticle
    ? opts.skillLabel || dl('长文章', '長文章', 'Essay')
    : dl('详情页标题 · 列表页自动隐藏', '詳情頁標題 · 列表頁自動隱藏', 'Detail title · hidden on timeline');
  hintRow.appendChild(hint);
  section.appendChild(hintRow);

  const titleEl = document.createElement('div');
  titleEl.setAttribute('role', 'textbox');
  titleEl.setAttribute('aria-label', dl('标题', '標題', 'Title'));
  titleEl.dataset.placeholder = dl('点击补充标题（用于详情页与关联阅读）', '點擊補充標題（用於詳情頁與關聯閱讀）', 'Click to add title (shown on detail & related)');
  titleEl.className =
    'font-headline text-[18px] font-semibold leading-snug text-on-surface rounded px-1.5 py-0.5 -mx-1.5 hover:bg-surface-container-low/70 focus:bg-surface-container-low focus:outline-none transition-colors cursor-text empty:before:content-[attr(data-placeholder)] empty:before:text-outline empty:before:font-normal empty:before:text-[15px]';
  titleEl.textContent = (opts.title || '').trim();
  opts.bindEditable(titleEl);
  titleEl.addEventListener('blur', () => {
    if (!(titleEl.textContent || '').trim()) {
      titleEl.replaceChildren();
    }
  });
  section.appendChild(titleEl);

  return section;
}
