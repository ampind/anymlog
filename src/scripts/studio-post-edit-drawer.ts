import {
  appendDraftVisualMedia,
  createDrawerTitleSection,
  DRAWER_TAB_ACTIVE_CLS,
  DRAWER_TAB_IDLE_CLS,
  renderDraftRelatedRow,
} from './studio-draft-editor';
import { attachSheetDragGesture } from './sheet-drag-gesture';
import { closeAnimatedOverlay, openAnimatedOverlay } from './overlay-transition';
import { renderDrawerFileAttachments } from './studio-publish-helpers';
import {
  attachRichMarkdownEditable,
  editableDomToMarkdown,
} from './studio-selection-toolbar';
import { renderInteractiveTagEditorV2, type StudioTagStat } from './studio-tag-editor';

function bindPlainEditable(
  el: HTMLElement,
  onInput: (val: string) => void,
  singleLine = false
) {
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
  if (singleLine) {
    el.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        el.blur();
      }
    });
  } else {
    attachRichMarkdownEditable(el, el.textContent || '', onInput);
  }
  el.addEventListener('paste', (e) => {
    e.preventDefault();
    const plain = e.clipboardData?.getData('text/plain') || '';
    const clean = singleLine ? plain.replace(/[\r\n]+/g, ' ') : plain;
    document.execCommand('insertText', false, clean);
  });
  el.addEventListener('input', () => {
    if (singleLine) {
      const raw = (el.innerText || '').replace(/\r\n/g, '\n');
      onInput(raw.replace(/\n+/g, ' ').trim());
    } else {
      onInput(editableDomToMarkdown(el));
    }
  });
}

export interface PostEditDrawerController {
  open: (post: any) => void;
  close: () => void;
}

export function initPostEditDrawer(opts: {
  getSkills: () => Array<any>;
  getAllPosts: () => Array<any>;
  getAllTagStats: () => StudioTagStat[];
  onSaved: () => Promise<void>;
}): PostEditDrawerController {
  const modal = document.getElementById('post-edit-modal');
  const visualPane = document.getElementById('edit-visual-pane');
  const sourcePane = document.getElementById('edit-source-pane');
  const sourceTextarea = document.getElementById(
    'edit-modal-textarea'
  ) as HTMLTextAreaElement | null;
  const feedbackEl = document.getElementById('edit-modal-feedback');
  const privateChk = document.getElementById('chk-edit-private') as HTMLInputElement | null;
  const tabVisualBtn = document.getElementById('btn-edit-tab-visual');
  const tabSourceBtn = document.getElementById('btn-edit-tab-source');
  const closeBtn = document.getElementById('btn-close-edit-modal');
  const saveBtn = document.getElementById('btn-save-edit-modal') as HTMLButtonElement | null;

  let activePost: any = null;
  let activeTab: 'visual' | 'source' = 'visual';
  let sourceEdited = false;

  function setFeedback(text: string, isError = false) {
    if (!feedbackEl) return;
    feedbackEl.textContent = text;
    feedbackEl.className = isError
      ? 'font-body text-body-sm text-accent'
      : 'font-body text-body-sm text-on-surface-variant';
  }

  function syncSourceTextToActivePost() {
    if (!sourceTextarea || !activePost) return;
    const raw = sourceTextarea.value.replace(/\r\n?/g, '\n');
    const fmMatch = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
    if (fmMatch) {
      const fmBlock = fmMatch[1];
      activePost.markdown = fmMatch[2].trim();
      const titleMatch = /^title:\s*(.+)$/m.exec(fmBlock);
      if (titleMatch) {
        activePost.title = titleMatch[1].trim().replace(/^['"]|['"]$/g, '');
      }
      const visMatch = /^visibility:\s*(public|private)\s*$/m.exec(fmBlock);
      if (visMatch) {
        activePost.visibility = visMatch[1];
        if (privateChk) privateChk.checked = activePost.visibility === 'private';
      }
    } else {
      activePost.markdown = raw.trim();
    }
    activePost.rawMarkdownFile = raw;
  }

  function setTab(tab: 'visual' | 'source') {
    if (tab === 'visual' && sourceEdited && activePost) {
      syncSourceTextToActivePost();
      renderVisual();
    }
    activeTab = tab;
    if (!visualPane || !sourcePane) return;
    const isVisual = tab === 'visual';
    visualPane.hidden = !isVisual;
    sourcePane.hidden = isVisual;
    if (tabVisualBtn) tabVisualBtn.className = isVisual ? DRAWER_TAB_ACTIVE_CLS : DRAWER_TAB_IDLE_CLS;
    if (tabSourceBtn) tabSourceBtn.className = isVisual ? DRAWER_TAB_IDLE_CLS : DRAWER_TAB_ACTIVE_CLS;
  }

  function renderVisual() {
    if (!visualPane || !activePost) return;
    const skills = opts.getSkills();
    const sk = skills.find((s) => s.slug === activePost.skill) || skills[0] || {};
    const display = sk.display || { container: 'stream', font: 'sans' };
    const images = (activePost.media || []).filter((m: any) => m.type === 'image');
    const fileAttachments = (activePost.media || []).filter((m: any) => m.type === 'file');

    visualPane.replaceChildren();

    const wrapper = document.createElement('div');
    wrapper.className = 'flex flex-col gap-gutter-md';

    const titleSection = createDrawerTitleSection({
      title: activePost.title || '',
      isLongArticle: display.container === 'framed',
      skillLabel: sk.name || '长文章',
      bindEditable: (el) =>
        bindPlainEditable(
          el,
          (val) => {
            activePost.title = val;
            sourceEdited = false;
            setFeedback('有未保存的修改');
          },
          true
        ),
    });
    wrapper.appendChild(titleSection);

    if (display.container === 'framed' && images[0]) {
      const cover = document.createElement('img');
      cover.src = images[0].src;
      cover.className = 'w-full h-44 object-cover rounded-md border border-outline-variant';
      wrapper.appendChild(cover);
    }

    const bodyEl = document.createElement('div');
    bodyEl.className = `prose-sanctuary ${
      display.font === 'serif' ? 'font-headline' : 'font-body'
    } text-body-md text-on-surface leading-relaxed`;
    bodyEl.textContent = activePost.markdown || '';
    bindPlainEditable(bodyEl, (val) => {
      activePost.markdown = val;
      sourceEdited = false;
      setFeedback('有未保存的修改');
    });
    wrapper.appendChild(bodyEl);

    appendDraftVisualMedia(wrapper, activePost, {
      onMediaChanged: () => {
        sourceEdited = false;
        setFeedback('媒体已更新（点击保存生效）');
        renderVisual();
      },
      onStatus: (msg, isErr) => setFeedback(msg, Boolean(isErr)),
    });

    const metaBar = document.createElement('div');
    metaBar.className =
      'flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs font-mono text-mono-sm text-on-surface-variant';
    const isPriv = activePost.visibility === 'private';
    const privHtml = isPriv
      ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm border border-accent/40 text-accent font-body text-label-md"><span class="material-symbols-outlined text-[13px]" aria-hidden="true">lock</span><span>私密</span></span>`
      : '';
    metaBar.innerHTML = `<div class="flex items-center gap-gutter-sm">${privHtml}<span class="tabular-nums">${activePost.displayTime || ''}</span><span class="font-body text-label-md text-primary">${(activePost.tags || []).map((t: string) => '#' + t).join(' ')}</span></div><div class="flex items-center gap-gutter-md tabular-nums"><span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-[14px]" aria-hidden="true">favorite</span><span>${activePost.likesCount || 0}</span></span><span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-[14px]" aria-hidden="true">chat_bubble_outline</span><span>${(activePost.comments || []).length}</span></span></div>`;

    const tagEditorNode = renderInteractiveTagEditorV2({
      draft: activePost,
      allTagStats: opts.getAllTagStats(),
      sourceEditor: sourceTextarea,
      onUpdated: () => {
        sourceEdited = false;
        setFeedback('有未保存的修改');
      },
    });

    const relatedRow = renderDraftRelatedRow({
      draft: activePost,
      resolvePostTitle: (slug) => {
        const p = opts.getAllPosts().find((i) => i.slug === slug);
        return p?.title || p?.summary?.slice(0, 18) || slug;
      },
      onRemoveSlug: (slug) => {
        activePost.related = (activePost.related || []).filter((s: string) => s !== slug);
        sourceEdited = false;
        setFeedback('有未保存的修改');
        renderVisual();
      },
    });

    if (relatedRow) visualPane.append(wrapper, metaBar, tagEditorNode, relatedRow);
    else visualPane.append(wrapper, metaBar, tagEditorNode);
  }

  function close(instant = false) {
    if (modal) closeAnimatedOverlay(modal, instant ? 0 : 250);
    activePost = null;
  }

  function open(post: any) {
    activePost = {
      ...post,
      tags: Array.isArray(post.tags) ? [...post.tags] : [],
      related: Array.isArray(post.related) ? [...post.related] : [],
      media: Array.isArray(post.media) ? [...post.media] : [],
      rawMarkdownFile: post.rawFileContent || '',
    };
    sourceEdited = false;
    if (sourceTextarea) sourceTextarea.value = post.rawFileContent || '';
    if (privateChk) privateChk.checked = activePost.visibility === 'private';
    setFeedback('已同步最新内容');
    renderVisual();
    setTab('visual');
    if (modal) openAnimatedOverlay(modal);
  }

  sourceTextarea?.addEventListener('input', () => {
    sourceEdited = true;
    setFeedback('源码有未保存的修改');
  });

  privateChk?.addEventListener('change', () => {
    if (!activePost) return;
    activePost.visibility = privateChk.checked ? 'private' : 'public';
    sourceEdited = false;
    setFeedback('有未保存的修改');
    renderVisual();
  });

  tabVisualBtn?.addEventListener('click', () => setTab('visual'));
  tabSourceBtn?.addEventListener('click', () => setTab('source'));
  closeBtn?.addEventListener('click', () => close(false));

  // Clicking the gray backdrop overlay closes the drawer
  modal?.addEventListener('click', (ev) => {
    if (ev.target === modal) close(false);
  });

  attachSheetDragGesture({
    panel: document.getElementById('edit-modal-panel'),
    backdrop: modal,
    handle: document.getElementById('edit-modal-handle'),
    scrollEl: visualPane,
    mobileOnly: true,
    onDismiss: () => close(true),
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && modal && !modal.hidden) close(false);
  });

  saveBtn?.addEventListener('click', async () => {
    if (!activePost) return;
    saveBtn.disabled = true;
    setFeedback('保存中…');
    try {
      const payload =
        activeTab === 'source' && sourceEdited && sourceTextarea
          ? { rawFileContent: sourceTextarea.value }
          : {
              title: activePost.title || '',
              markdown: activePost.markdown || '',
              tags: activePost.tags || ['日常'],
              related: activePost.related || [],
              media: Array.isArray(activePost.media) ? activePost.media : [],
              visibility: activePost.visibility === 'private' ? 'private' : 'public',
            };
      const res = await fetch(`/api/studio/posts/${encodeURIComponent(activePost.slug)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        if (sourceTextarea && data.post?.rawFileContent) {
          sourceTextarea.value = data.post.rawFileContent;
        }
        setFeedback('已保存并更新内存索引');
        await opts.onSaved();
        window.setTimeout(close, 360);
      } else {
        setFeedback(data.error || '保存失败', true);
      }
    } finally {
      saveBtn.disabled = false;
    }
  });

  return { open, close };
}
