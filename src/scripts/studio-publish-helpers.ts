/**
 * 书斋后台「内容发布台」增强交互模块：
 * 1. 输入框粘贴图片/文件上传（Ctrl/Cmd+V，单文件上限 20MB）
 * 2. 待发多类型附件条（图片缩略图 / 可预览文档代码实线胶囊 / 仅下载虚线胶囊）
 * 3. 右侧 1:1 预览区：流内文档/代码直出预览卡 + 仅下载虚线卡
 * 4. 右侧 1:1 预览区：可交互标签编辑栏（删除、输入新增、常用标签快捷点选，实时同步 .md Frontmatter）
 */

export const CLIENT_MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

function escapeAttr(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderUserBubbleMediaHtml(mediaList: Array<any>): string {
  if (!mediaList || mediaList.length === 0) return '';
  return `<div class="flex flex-wrap gap-gutter-xs">${mediaList
    .map((m) => {
      const src = escapeAttr(m.src || '');
      const name = escapeAttr(m.name || m.title || (m.type === 'image' ? '图片' : m.type === 'audio' ? '音频附件' : m.type === 'video' ? '视频附件' : '文件附件'));
      const sizeStr = escapeAttr(formatClientFileSize(m.sizeBytes));
      if (m.type === 'image') {
        return `<button type="button" class="btn-preview-attachment p-0 border-0 bg-transparent rounded overflow-hidden cursor-zoom-in hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-attachment-src="${src}" data-attachment-name="${name}" data-attachment-ext="IMAGE" data-attachment-size="${sizeStr}" data-attachment-kind="image" title="点击查看大图"><img src="${src}" alt="${name}" class="w-16 h-16 rounded object-cover block" /></button>`;
      }
      if (m.type === 'video' || m.type === 'audio') {
        const kind = m.type;
        const icon = kind === 'audio' ? 'graphic_eq' : 'videocam';
        const label = kind === 'audio' ? (m.title || '音频附件') : '视频附件';
        return `<button type="button" class="btn-preview-attachment inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-surface/80 border border-outline-variant hover:border-primary text-on-surface font-mono text-mono-sm cursor-pointer transition-colors" data-attachment-src="${src}" data-attachment-name="${escapeAttr(label)}" data-attachment-ext="${kind.toUpperCase()}" data-attachment-size="${sizeStr}" data-attachment-kind="${kind}" title="点击预览"><span class="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">${icon}</span><span class="max-w-[180px] truncate">${escapeAttr(label)}</span></button>`;
      }
      if (m.type === 'file' && m.previewable) {
        const ext = escapeAttr(String(m.ext || 'FILE').toUpperCase());
        const kind = escapeAttr(m.previewKind || 'text');
        const icon = getClientFileIcon(m);
        return `<button type="button" class="btn-preview-attachment inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-surface/85 border border-outline-variant hover:border-primary text-on-surface font-mono text-mono-sm cursor-pointer transition-colors" data-attachment-src="${src}" data-attachment-name="${name}" data-attachment-ext="${ext}" data-attachment-size="${sizeStr}" data-attachment-kind="${kind}" title="点击展卷预览"><span class="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">${icon}</span><span class="max-w-[200px] truncate">${name}</span></button>`;
      }
      const sep = String(m.src || '').includes('?') ? '&' : '?';
      const dlHref = escapeAttr(`${m.src || ''}${sep}download=1&name=${encodeURIComponent(m.name || 'attachment')}`);
      return `<a href="${dlHref}" download="${name}" class="inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-surface/70 border border-dashed border-outline-variant hover:border-primary text-on-surface-variant font-mono text-mono-sm max-w-[220px] truncate" title="仅支持下载"><span class="material-symbols-outlined text-[15px] text-outline" aria-hidden="true">${getClientFileIcon(m)}</span><span class="truncate">${name}</span></a>`;
    })
    .join('')}</div>`;
}

export function formatClientFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getClientFileIcon(m: any): string {
  const ext = String(m?.ext || '').toUpperCase();
  if (m?.previewKind === 'pdf' || ext === 'PDF') return 'picture_as_pdf';
  if (m?.previewKind === 'code') return 'code';
  if (m?.previewKind === 'csv' || ext === 'XLSX' || ext === 'XLS') return 'table_chart';
  if (m?.previewKind === 'docx' || m?.previewKind === 'markdown' || m?.previewKind === 'text' || ext === 'DOC') {
    return 'description';
  }
  if (ext === 'PPTX' || ext === 'PPT' || ext === 'KEY') return 'slideshow';
  if (['ZIP', 'TAR', 'GZ', 'TGZ', '7Z', 'RAR'].includes(ext)) return 'folder_zip';
  return 'attach_file';
}

export function renderStagedAttachmentStrip(
  container: HTMLElement | null,
  stagedMedia: Array<any>,
  onRemove: (idx: number) => void
) {
  if (!container) return;
  if (stagedMedia.length === 0) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }
  container.hidden = false;
  container.replaceChildren();

  stagedMedia.forEach((m, idx) => {
    if (m.type === 'image') {
      const isUploading = Boolean(m._uploading);
      const box = document.createElement('div');
      box.className =
        'relative w-11 h-11 rounded border border-outline-variant hover:border-primary overflow-hidden bg-surface-container-lowest shrink-0 group transition-colors';
      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = isUploading
        ? 'block w-full h-full p-0 border-0 bg-transparent cursor-wait'
        : 'btn-preview-attachment block w-full h-full p-0 border-0 bg-transparent cursor-zoom-in';
      previewBtn.title = isUploading ? 'Uploading…' : '点击预览大图';
      if (!isUploading) {
        previewBtn.dataset.attachmentSrc = m.src || '';
        previewBtn.dataset.attachmentName = m.name || `图片 ${idx + 1}`;
        previewBtn.dataset.attachmentExt = 'IMAGE';
        previewBtn.dataset.attachmentSize = formatClientFileSize(m.sizeBytes);
        previewBtn.dataset.attachmentKind = 'image';
      }
      const img = document.createElement('img');
      img.src = m.src;
      img.alt = m.name || `图片 ${idx + 1}`;
      img.className = `w-full h-full object-cover block ${isUploading ? 'opacity-70' : ''}`;
      previewBtn.appendChild(img);
      if (isUploading) {
        const loader = document.createElement('div');
        loader.className =
          'absolute inset-0 z-[5] bg-on-surface/35 flex items-center justify-center pointer-events-none';
        loader.innerHTML =
          '<span class="w-4 h-4 rounded-full border-2 border-surface/35 border-t-surface animate-spin" aria-hidden="true"></span>';
        box.appendChild(loader);
      }
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.setAttribute('aria-label', '移除图片');
      rmBtn.className =
        'absolute top-0.5 right-0.5 z-10 w-4 h-4 rounded-full bg-on-surface/70 text-surface flex items-center justify-center text-[11px] leading-none hover:bg-accent';
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onRemove(idx);
      });
      box.append(previewBtn, rmBtn);
      container.appendChild(box);
      return;
    }

    const isUploading = Boolean(m._uploading);
    const isFile = m.type === 'file';
    const isDownloadOnly = isFile && !m.previewable;
    const canPreview = !isDownloadOnly && !isUploading;
    const pill = document.createElement('div');
    pill.className = isDownloadOnly
      ? 'inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-surface-container-low border border-dashed border-outline-variant font-body text-label-md text-on-surface-variant'
      : 'inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded bg-surface border border-outline-variant hover:border-primary font-body text-label-md text-on-surface transition-colors';

    const icon = document.createElement('span');
    if (isUploading) {
      icon.className = 'w-3.5 h-3.5 rounded-full border-2 border-primary/25 border-t-primary animate-spin shrink-0';
      icon.setAttribute('aria-hidden', 'true');
    } else {
      icon.className = `material-symbols-outlined text-[15px] ${isDownloadOnly ? 'text-outline' : 'text-primary'}`;
      icon.textContent =
        m.type === 'audio' ? 'graphic_eq' : m.type === 'video' ? 'videocam' : getClientFileIcon(m);
    }

    const label = document.createElement('span');
    label.className = 'max-w-[160px] truncate';
    const sizeStr = formatClientFileSize(m.sizeBytes);
    const displayTitle =
      m.type === 'audio'
        ? `${m.title || '录音/音频'} (${m.duration || 0}s)`
        : m.type === 'video'
          ? `视频 (${m.duration || 0}s)`
          : `${m.name || '附件'}${sizeStr ? ` · ${sizeStr}` : ''}`;
    label.textContent = displayTitle;

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.setAttribute('aria-label', '移除附件');
    rmBtn.className = 'text-on-surface-variant hover:text-accent ml-1 leading-none';
    rmBtn.textContent = '×';
    rmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onRemove(idx);
    });

    if (canPreview) {
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'btn-preview-attachment inline-flex items-center gap-gutter-xs p-0 border-0 bg-transparent text-inherit cursor-pointer';
      trigger.title = '点击预览';
      trigger.dataset.attachmentSrc = m.src || '';
      trigger.dataset.attachmentName = m.name || m.title || displayTitle;
      trigger.dataset.attachmentExt = isFile ? String(m.ext || 'FILE').toUpperCase() : m.type.toUpperCase();
      trigger.dataset.attachmentSize = sizeStr;
      trigger.dataset.attachmentKind = isFile ? m.previewKind || 'text' : m.type;
      trigger.append(icon, label);
      pill.append(trigger, rmBtn);
    } else {
      pill.title = '该格式仅支持下载，暂不支持在线预览';
      pill.append(icon, label, rmBtn);
    }
    container.appendChild(pill);
  });
}

export function bindPasteUploadToStudio(
  targets: Array<HTMLElement | null>,
  uploadFn: (files: File[]) => Promise<void>
) {
  const handlePaste = async (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items || items.length === 0) return;

    const pastedFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const raw = item.getAsFile();
        if (!raw) continue;
        if (!raw.name || raw.name === 'image.png') {
          const ext = raw.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          const named = new File([raw], `粘贴截图-${Date.now().toString(36)}.${ext}`, {
            type: raw.type || 'image/png',
          });
          pastedFiles.push(named);
        } else {
          pastedFiles.push(raw);
        }
      }
    }

    if (pastedFiles.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      await uploadFn(pastedFiles);
    }
  };

  const handledEvents = new WeakSet<Event>();
  const guardedHandlePaste = (e: Event) => {
    if (handledEvents.has(e)) return;
    handledEvents.add(e);
    void handlePaste(e as ClipboardEvent);
  };

  targets.forEach((el) => el?.addEventListener('paste', guardedHandlePaste));
}

export function renderDrawerFileAttachments(files: Array<any>): HTMLElement | null {
  if (!files || files.length === 0) return null;
  const list = document.createElement('div');
  list.className = 'flex flex-col gap-gutter-sm';

  files.forEach((f) => {
    const sizeText = formatClientFileSize(f.sizeBytes);
    const metaText = `${f.ext || 'FILE'}${sizeText ? ` · ${sizeText}` : ''}`;

    if (f.previewable) {
      const card = document.createElement('div');
      card.className =
        'w-full rounded-md border border-outline-variant bg-surface-container-lowest overflow-hidden';
      const head = document.createElement('div');
      head.className =
        'min-h-[38px] px-gutter-md py-1 bg-surface-container-low border-b border-outline-variant flex items-center justify-between gap-gutter-sm';
      head.innerHTML = `<div class="flex items-center gap-1.5 min-w-0 flex-1"><span class="material-symbols-outlined text-[15px] text-primary shrink-0">${getClientFileIcon(f)}</span><span class="file-name font-body text-[13px] font-medium text-on-surface truncate"></span><span class="font-mono text-label-md text-on-surface-variant shrink-0">${metaText}</span></div><button type="button" class="btn-preview-attachment px-2 py-0.5 rounded border border-outline-variant bg-surface font-body text-label-md text-primary hover:border-primary shrink-0" data-attachment-src="${escapeAttr(f.src)}" data-attachment-name="${escapeAttr(f.name || '文档附件')}" data-attachment-ext="${escapeAttr(String(f.ext || 'FILE').toUpperCase())}" data-attachment-size="${escapeAttr(sizeText)}" data-attachment-kind="${escapeAttr(f.previewKind || 'text')}">展卷</button>`;
      const nameEl = head.querySelector('.file-name');
      if (nameEl) nameEl.textContent = f.name || '文档附件';
      card.appendChild(head);

      const body = document.createElement('div');
      body.className = 'relative max-h-[180px] overflow-hidden px-gutter-md py-gutter-sm text-body-sm';
      if (f.previewKind === 'code' || f.previewKind === 'text') {
        body.classList.add('bg-surface-container-low');
        const pre = document.createElement('pre');
        pre.className = 'font-mono text-[12px] leading-relaxed text-on-surface whitespace-pre m-0';
        pre.textContent = Array.isArray(f.previewLines) ? f.previewLines.slice(0, 10).join('\n') : '';
        body.appendChild(pre);
      } else if (f.previewKind === 'pdf') {
        body.classList.add('bg-surface-container-low');
        const p = document.createElement('p');
        p.className = 'font-body text-label-md text-on-surface-variant';
        p.textContent = 'PDF 文档将在前台直接内嵌展示并支持「展卷」全屏阅读。';
        body.appendChild(p);
      } else {
        const inner = document.createElement('div');
        inner.className = 'prose-sanctuary text-body-sm text-on-surface';
        inner.innerHTML = f.previewHtml || '';
        body.appendChild(inner);
      }
      const feather = document.createElement('div');
      feather.className =
        'pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface-container-lowest to-transparent';
      body.appendChild(feather);
      card.appendChild(body);
      list.appendChild(card);
    } else {
      const card = document.createElement('div');
      card.className =
        'w-full px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-dashed border-outline-variant flex items-center justify-between gap-gutter-sm';
      card.innerHTML = `<div class="flex items-center gap-gutter-sm min-w-0"><span class="w-8 h-8 rounded bg-surface-container text-outline flex items-center justify-center shrink-0"><span class="material-symbols-outlined text-[18px]">${getClientFileIcon(f)}</span></span><div class="flex flex-col min-w-0"><span class="file-name font-body text-body-sm font-medium text-on-surface truncate"></span><span class="font-mono text-label-md text-outline">${metaText} · 仅支持下载</span></div></div><span class="px-2 py-0.5 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant shrink-0">下载</span>`;
      const nameEl = card.querySelector('.file-name');
      if (nameEl) nameEl.textContent = f.name || '下载附件';
      list.appendChild(card);
    }
  });

  return list;
}

export function syncTagsIntoMarkdownFrontmatter(rawMarkdownFile: string, tags: string[]): string {
  const cleanTags = tags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean);
  const yamlTags =
    cleanTags.length > 0
      ? `tags:\n${cleanTags.map((t) => `  - ${JSON.stringify(t)}`).join('\n')}`
      : 'tags: []';

  const fmMatch = rawMarkdownFile.match(/^---\n([\s\S]*?)\n---/);
  if (!fmMatch) return rawMarkdownFile;

  let fm = fmMatch[1];
  if (/^tags:[ \t]*\[.*\]/m.test(fm)) {
    fm = fm.replace(/^tags:[ \t]*\[.*\]/m, yamlTags);
  } else if (/^tags:\n(?:[ \t]+-[ \t]+.*\n?)*/m.test(fm)) {
    fm = fm.replace(/^tags:\n(?:[ \t]+-[ \t]+.*\n?)*/m, `${yamlTags}\n`);
  } else {
    fm = `${fm}\n${yamlTags}`;
  }
  return rawMarkdownFile.replace(fmMatch[0], `---\n${fm}\n---`);
}

export function renderInteractiveTagEditor(params: {
  draft: any;
  activeTags: string[];
  sourceEditor: HTMLTextAreaElement | null;
  onUpdated: () => void;
}): HTMLElement {
  const { draft, activeTags, sourceEditor, onUpdated } = params;
  const section = document.createElement('div');
  section.className =
    'pt-gutter-md mt-gutter-xs border-t border-outline-variant flex flex-col gap-gutter-sm';

  const currentTags: string[] = Array.isArray(draft.tags) ? [...draft.tags] : [];

  function commitTags(nextTags: string[]) {
    const deduped = Array.from(
      new Set(nextTags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean))
    ).slice(0, 8);
    draft.tags = deduped;
    if (draft.rawMarkdownFile) {
      draft.rawMarkdownFile = syncTagsIntoMarkdownFrontmatter(draft.rawMarkdownFile, deduped);
      if (sourceEditor) sourceEditor.value = draft.rawMarkdownFile;
    }
    onUpdated();
  }

  // Row 1: Current tags with remove × + inline "+ 添加标签" input (aligned with Stitch v13 w-8 column)
  const topRow = document.createElement('div');
  topRow.className = 'flex items-start gap-gutter-sm';

  const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
  const pl = (cn: string, tw: string, en: string) => (loc === 'en' ? en : loc === 'zh-TW' ? tw : cn);
  const titleLabel = document.createElement('span');
  titleLabel.className = 'font-body text-label-md text-on-surface-variant shrink-0 pt-1 w-12';
  titleLabel.textContent = pl('标签', '標籤', 'Tags');
  topRow.appendChild(titleLabel);

  const tagsWrap = document.createElement('div');
  tagsWrap.className = 'flex-1 flex flex-wrap items-center gap-1.5';

  currentTags.forEach((tag) => {
    const chip = document.createElement('span');
    chip.className =
      'inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded bg-surface-container-low border border-outline-variant font-body text-label-md text-primary';
    const txt = document.createElement('span');
    txt.textContent = `#${tag}`;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.setAttribute('aria-label', `移除标签 ${tag}`);
    rm.className = 'text-on-surface-variant hover:text-accent leading-none';
    rm.textContent = '×';
    rm.addEventListener('click', () => {
      commitTags(currentTags.filter((t) => t !== tag));
    });
    chip.append(txt, rm);
    tagsWrap.appendChild(chip);
  });

  const addInput = document.createElement('input');
  addInput.type = 'text';
  addInput.placeholder = pl('+ 添加标签', '+ 新增標籤', '+ Add tag');
  addInput.maxLength = 16;
  addInput.className =
    'h-7 w-24 px-gutter-sm rounded bg-surface-container-lowest border border-outline-variant font-body text-label-md text-on-surface placeholder:text-on-surface-variant placeholder:opacity-60 focus:outline-none focus:border-primary';
  addInput.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const val = addInput.value.replace(/^#+/, '').replace(/,/g, '').trim();
      if (val) {
        commitTags([...currentTags, val]);
      }
    }
  });
  tagsWrap.appendChild(addInput);
  topRow.appendChild(tagsWrap);
  section.appendChild(topRow);

  // Row 2: Quick-pick existing active tags
  const quickTags = Array.from(
    new Set([...activeTags, '日常', '读书', '光影', '随想', '茶事', '工具'])
  ).slice(0, 10);

  if (quickTags.length > 0) {
    const quickRow = document.createElement('div');
    quickRow.className = 'flex items-start gap-gutter-sm';
    const hint = document.createElement('span');
    hint.className = 'font-body text-label-md text-on-surface-variant opacity-70 shrink-0 pt-0.5 w-12';
    hint.textContent = pl('常用', '常用', 'Common');
    quickRow.appendChild(hint);

    const quickWrap = document.createElement('div');
    quickWrap.className = 'flex-1 flex flex-wrap items-center gap-1.5';

    quickTags.forEach((tag) => {
      const selected = currentTags.includes(tag);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = selected
        ? 'px-gutter-sm py-0.5 rounded border border-primary/30 bg-secondary-container font-body text-label-md text-primary transition-colors'
        : 'px-gutter-sm py-0.5 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:border-primary hover:text-primary transition-colors';
      btn.textContent = `#${tag}`;
      btn.addEventListener('click', () => {
        if (selected) commitTags(currentTags.filter((t) => t !== tag));
        else commitTags([...currentTags, tag]);
      });
      quickWrap.appendChild(btn);
    });
    quickRow.appendChild(quickWrap);
    section.appendChild(quickRow);
  }

  return section;
}
