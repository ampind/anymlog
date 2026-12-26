import { CLIENT_MAX_ATTACHMENT_BYTES } from './studio-publish-helpers';

const MAX_IMAGES = 9;

async function uploadSingleFileToStudio(file: File): Promise<any> {
  if (file.size > CLIENT_MAX_ATTACHMENT_BYTES) {
    throw new Error(`「${file.name}」超过 20MB 限制`);
  }
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/studio/media/upload', { method: 'POST', body: fd });
  const data = await res.json();
  if (!res.ok || !data.ok || !data.media) {
    throw new Error(data.error || `上传「${file.name}」失败`);
  }
  return data.media;
}

function createRemoveBtn(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.className =
    'btn-remove-drawer-media absolute top-1.5 right-1.5 z-10 w-5 h-5 lg:w-[22px] lg:h-[22px] rounded-full bg-black/50 lg:bg-black/60 hover:bg-accent text-white inline-flex items-center justify-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer';
  btn.innerHTML =
    '<span class="material-symbols-outlined text-[13px] leading-none" aria-hidden="true">close</span>';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return btn;
}

export function renderEditableMediaSection(opts: {
  wrapper: HTMLElement;
  item: { title?: string; media?: any[] };
  onMediaChanged: () => void;
  onStatus?: (msg: string, isError?: boolean) => void;
}): void {
  const mediaList: any[] = Array.isArray(opts.item.media) ? opts.item.media : [];
  opts.item.media = mediaList;

  const images = mediaList.filter((m) => m?.type === 'image');
  const audios = mediaList.filter((m) => m?.type === 'audio');
  const videos = mediaList.filter((m) => m?.type === 'video');
  const files = mediaList.filter((m) => m?.type === 'file');

  const removeMediaItem = (target: any) => {
    const idx = mediaList.indexOf(target);
    if (idx >= 0) {
      mediaList.splice(idx, 1);
      opts.onMediaChanged();
    }
  };

  async function handleUploadFiles(fileList: FileList | File[]) {
    const arr = Array.from(fileList || []);
    if (arr.length === 0) return;
    opts.onStatus?.(`正在上传 ${arr.length} 个文件…`);
    let uploadedCount = 0;
    try {
      for (const f of arr) {
        const uploaded = await uploadSingleFileToStudio(f);
        if (uploaded.type === 'image' && mediaList.filter((m) => m?.type === 'image').length >= MAX_IMAGES) {
          opts.onStatus?.(`最多支持 ${MAX_IMAGES} 张图片`, true);
          break;
        }
        mediaList.push(uploaded);
        uploadedCount += 1;
      }
      if (uploadedCount > 0) {
        opts.onMediaChanged();
        opts.onStatus?.(`已添加 ${uploadedCount} 项媒体`);
      }
    } catch (err: unknown) {
      opts.onStatus?.((err as Error)?.message || '媒体上传失败', true);
    }
  }

  function pickFiles(accept: string) {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (accept) input.accept = accept;
    input.addEventListener('change', () => {
      if (input.files && input.files.length > 0) {
        void handleUploadFiles(input.files);
      }
    });
    input.click();
  }

  const section = document.createElement('div');
  section.className = 'drawer-media-editor flex flex-col gap-2.5';

  // 1. Audio cards
  audios.forEach((audio) => {
    const audioBox = document.createElement('div');
    audioBox.className =
      'relative group p-gutter-md pr-9 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm';
    audioBox.innerHTML = `<span class="font-body text-label-md text-primary truncate">音频 · ${audio.title || opts.item.title || '语音记录'}</span><audio controls src="${audio.src}" class="h-8 max-w-[190px]"></audio>`;
    audioBox.appendChild(createRemoveBtn('删除音频', () => removeMediaItem(audio)));
    section.appendChild(audioBox);
  });

  // 2. Video cards
  videos.forEach((video) => {
    const vidWrap = document.createElement('div');
    vidWrap.className = 'relative group rounded-md overflow-hidden border border-outline-variant bg-surface-container-low';
    const vid = document.createElement('video');
    vid.src = video.src;
    if (video.poster) vid.poster = video.poster;
    vid.controls = true;
    vid.className = 'w-full aspect-video object-cover block';
    vidWrap.append(vid, createRemoveBtn('删除视频', () => removeMediaItem(video)));
    section.appendChild(vidWrap);
  });

  // 3. Image grid (1–9 images) + inline dashed "+ 添加图片" tile when 1–8 images
  if (images.length > 0) {
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 sm:grid-cols-3 gap-2';
    images.slice(0, MAX_IMAGES).forEach((im, idx) => {
      const cell = document.createElement('div');
      cell.className =
        'drawer-media-img-item relative group h-32 rounded-md overflow-hidden border border-outline-variant bg-surface-container-low';
      const img = document.createElement('img');
      img.src = im.src;
      img.alt = im.alt || im.name || `配图 ${idx + 1}`;
      img.className = 'btn-preview-attachment w-full h-full object-cover block cursor-zoom-in';
      Object.assign(img.dataset, {
        attachmentSrc: im.src,
        attachmentName: im.name || `图片 ${idx + 1}`,
        attachmentExt: 'IMAGE',
        attachmentKind: 'image',
      });
      cell.append(img, createRemoveBtn(`删除图片 ${idx + 1}`, () => removeMediaItem(im)));
      grid.appendChild(cell);
    });
    section.appendChild(grid);
  }

  // 4. Document / file attachment cards
  if (files.length > 0) {
    const filesWrap = document.createElement('div');
    filesWrap.className = 'flex flex-col gap-1.5';
    files.forEach((f) => {
      const ext = (f.ext || 'FILE').toUpperCase();
      const row = document.createElement('div');
      row.className =
        'relative group rounded border border-outline-variant bg-surface-container-low px-3 py-2 pr-9 flex items-center justify-between gap-2';
      row.innerHTML = `<div class="flex items-center gap-2 min-w-0"><span class="px-1.5 py-0.5 rounded-sm bg-surface-container font-mono text-[10px] text-primary shrink-0">${ext}</span><span class="font-body text-body-sm text-on-surface truncate">${f.name || '附件'}</span></div>`;
      row.appendChild(createRemoveBtn(`删除附件 ${f.name || ''}`, () => removeMediaItem(f)));
      filesWrap.appendChild(row);
    });
    section.appendChild(filesWrap);
  }

  // 5. Full-width unified "添加附件" button (handles images, video, audio & documents)
  const addMoreBtn = document.createElement('button');
  addMoreBtn.type = 'button';
  addMoreBtn.className =
    'btn-drawer-add-media w-full h-9 px-3 rounded-md border border-dashed border-[#D6D3CB] bg-surface-container-low/65 hover:border-primary hover:bg-primary/[0.03] hover:text-primary font-body text-[12px] text-on-surface-variant inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer';
  const addAttachLabel = (() => {
    const loc = typeof window !== 'undefined' ? (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ : 'zh-CN';
    return loc === 'en' ? 'Add Attachment' : loc === 'zh-TW' ? '新增附件' : '添加附件';
  })();
  addMoreBtn.innerHTML =
    `<span class="material-symbols-outlined text-[15px] leading-none" aria-hidden="true">attach_file</span><span>${addAttachLabel}</span>`;
  addMoreBtn.addEventListener('click', () => pickFiles(''));
  section.appendChild(addMoreBtn);

  opts.wrapper.appendChild(section);
}
