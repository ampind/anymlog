import { closeAnimatedOverlay, openAnimatedOverlay } from './overlay-transition';

interface PreviewApiPayload {
  ok: boolean;
  error?: string;
  previewKind?: string;
  src?: string;
  name?: string;
  ext?: string;
  fullHtml?: string;
  fullText?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDownloadHref(src: string, name: string): string {
  const sep = src.includes('?') ? '&' : '?';
  return `${src}${sep}download=1&name=${encodeURIComponent(name)}`;
}

export function initAttachmentPreviewModal(): void {
  // Bind Folio Horizontal Gallery Carousels (1 / N Counter + Pine Dots + Pause Off-Screen Videos)
  document.querySelectorAll<HTMLElement>('.folio-gallery-track').forEach((track) => {
    const stage = track.parentElement;
    if (!stage) return;
    const counter = stage.querySelector<HTMLElement>('.folio-gallery-counter');
    const dots = Array.from(stage.querySelectorAll<HTMLElement>('.folio-gallery-dot'));
    const total = dots.length;
    if (total <= 1) return;

    track.addEventListener('scroll', () => {
      const width = track.clientWidth || 1;
      const idx = Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / width)));
      if (counter) counter.textContent = `${idx + 1} / ${total}`;
      dots.forEach((dot, i) => {
        dot.classList.toggle('bg-inverse-primary', i === idx);
        dot.classList.toggle('folio-stage-dot-inactive', i !== idx);
      });
      Array.from(track.children).forEach((slide, i) => {
        if (i !== idx) {
          slide.querySelectorAll('video').forEach((v) => !v.paused && v.pause());
        }
      });
    });
  });

  const modal = document.getElementById('attachment-preview-modal');
  const backdrop = document.getElementById('attachment-preview-backdrop');
  const closeBtn = document.getElementById('btn-attachment-preview-close');
  const titleEl = document.getElementById('attachment-preview-title');
  const metaEl = document.getElementById('attachment-preview-meta');
  const bodyEl = document.getElementById('attachment-preview-body');
  const downloadEl = document.getElementById('btn-attachment-preview-download') as HTMLAnchorElement | null;
  const copyBtn = document.getElementById('btn-attachment-preview-copy') as HTMLButtonElement | null;

  if (!modal || !titleEl || !metaEl || !bodyEl) return;

  let currentFullText = '';

  function closeModal() {
    if (!modal) return;
    document.body.style.overflow = '';
    currentFullText = '';
    if (copyBtn) copyBtn.hidden = true;
    closeAnimatedOverlay(modal, 200);
  }

  async function openModal(params: {
    src: string;
    name: string;
    ext: string;
    size: string;
    kind: string;
  }) {
    if (!modal || !titleEl || !metaEl || !bodyEl) return;
    titleEl.textContent = params.name;
    metaEl.textContent = params.size ? `${params.ext} · ${params.size}` : params.ext;
    if (downloadEl) {
      downloadEl.href = buildDownloadHref(params.src, params.name);
      downloadEl.download = params.name;
    }
    if (copyBtn) {
      copyBtn.hidden = true;
      copyBtn.textContent = '复制全文';
    }
    currentFullText = '';
    const loc = (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ || 'zh-CN';
    const loadingText = loc === 'en' ? 'Loading preview…' : loc === 'zh-TW' ? '正在載入預覽…' : '正在展卷加载内容…';
    bodyEl.innerHTML = `<div class="py-12 flex flex-col items-center justify-center gap-3 font-body text-body-sm text-on-surface-variant"><span class="w-6 h-6 rounded-full border-2 border-outline-variant/60 border-t-primary animate-spin" aria-hidden="true"></span><span>${loadingText}</span></div>`;
    openAnimatedOverlay(modal);
    document.body.style.overflow = 'hidden';

    if (params.kind === 'image') {
      bodyEl.innerHTML = `
        <div class="relative flex items-center justify-center min-h-[40vh]">
          <div class="preview-media-loader absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity duration-200"><span class="w-6 h-6 rounded-full border-2 border-outline-variant/60 border-t-primary animate-spin"></span></div>
          <img src="${escapeHtml(params.src)}" alt="${escapeHtml(params.name)}" class="max-w-full max-h-[75vh] w-auto h-auto object-contain rounded border border-outline-variant bg-surface-container-low opacity-0 transition-opacity duration-200" />
        </div>`;
      const img = bodyEl.querySelector('img');
      const loader = bodyEl.querySelector<HTMLElement>('.preview-media-loader');
      const done = () => {
        if (img) img.classList.remove('opacity-0');
        if (loader) {
          loader.style.opacity = '0';
          window.setTimeout(() => loader.remove(), 220);
        }
      };
      if (img) {
        if (img.complete && img.naturalWidth > 0) done();
        else {
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        }
      }
      return;
    }

    if (params.kind === 'video') {
      bodyEl.innerHTML = `
        <div class="relative flex items-center justify-center min-h-[40vh]">
          <div class="preview-media-loader absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity duration-200"><span class="w-6 h-6 rounded-full border-2 border-outline-variant/60 border-t-primary animate-spin"></span></div>
          <video src="${escapeHtml(params.src)}" controls playsinline class="max-w-full max-h-[75vh] w-auto h-auto rounded border border-outline-variant bg-on-surface/5"></video>
        </div>`;
      const vid = bodyEl.querySelector('video');
      const loader = bodyEl.querySelector<HTMLElement>('.preview-media-loader');
      const done = () => {
        if (loader) {
          loader.style.opacity = '0';
          window.setTimeout(() => loader.remove(), 220);
        }
      };
      if (vid) {
        if (vid.readyState >= 2) done();
        else {
          vid.addEventListener('loadeddata', done, { once: true });
          vid.addEventListener('error', done, { once: true });
        }
      }
      return;
    }

    if (params.kind === 'audio') {
      bodyEl.innerHTML = `
        <div class="py-12 flex flex-col items-center justify-center gap-gutter-md">
          <span class="material-symbols-outlined text-[36px] text-primary" aria-hidden="true">graphic_eq</span>
          <audio src="${escapeHtml(params.src)}" controls class="w-full max-w-md"></audio>
        </div>`;
      return;
    }

    try {
      const url = `/api/media/preview?src=${encodeURIComponent(params.src)}&name=${encodeURIComponent(params.name)}`;
      const res = await fetch(url);
      const data = (await res.json()) as PreviewApiPayload;
      if (!res.ok || !data.ok) {
        bodyEl.innerHTML = `<div class="py-12 text-center font-body text-body-sm text-accent">${escapeHtml(
          data.error || '无法加载附件预览，请直接下载原文件。'
        )}</div>`;
        return;
      }

      if (data.previewKind === 'pdf') {
        const pdfSrc = data.src || params.src;
        bodyEl.innerHTML = `
          <div class="flex flex-col gap-gutter-sm h-full">
            <iframe src="${escapeHtml(pdfSrc)}" title="${escapeHtml(params.name)}" class="w-full h-[72vh] rounded border border-outline-variant bg-surface-container-lowest"></iframe>
            <div class="flex justify-end">
              <a href="${escapeHtml(pdfSrc)}" target="_blank" rel="noopener noreferrer" class="font-body text-label-md text-primary hover:underline underline-offset-4">在新窗口打开 PDF ↗</a>
            </div>
          </div>`;
        return;
      }

      if (data.previewKind === 'code' || data.previewKind === 'text') {
        const fullText = data.fullText || '';
        currentFullText = fullText;
        if (copyBtn) copyBtn.hidden = false;
        const lines = fullText.replace(/\r\n?/g, '\n').split('\n');
        const numsHtml = lines.map((_, idx) => `<div>${idx + 1}</div>`).join('');
        bodyEl.innerHTML = `
          <div class="rounded-md border border-outline-variant bg-surface-container-low p-gutter-md overflow-x-auto">
            <div class="flex gap-gutter-md font-mono text-mono-sm leading-relaxed">
              <div class="text-on-surface-variant/75 select-none text-right pr-gutter-sm border-r border-outline-variant shrink-0 tabular-nums" aria-hidden="true">${numsHtml}</div>
              <pre class="text-on-surface whitespace-pre m-0 flex-1">${escapeHtml(fullText)}</pre>
            </div>
          </div>`;
        return;
      }

      bodyEl.innerHTML = `<div class="prose-sanctuary font-body text-body-md text-on-surface leading-relaxed overflow-x-auto">${
        data.fullHtml || '<p class="text-on-surface-variant">该文档暂无可展示正文。</p>'
      }</div>`;
    } catch {
      bodyEl.innerHTML = `<div class="py-12 text-center font-body text-body-sm text-accent">网络异常，请稍后重试或直接下载原文件。</div>`;
    }
  }

  backdrop?.addEventListener('click', closeModal);
  closeBtn?.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) {
      closeModal();
    }
  });

  copyBtn?.addEventListener('click', async () => {
    if (!currentFullText || !copyBtn) return;
    try {
      await navigator.clipboard.writeText(currentFullText);
      copyBtn.textContent = '已复制';
      window.setTimeout(() => {
        if (copyBtn) copyBtn.textContent = '复制全文';
      }, 1500);
    } catch {
      copyBtn.textContent = '复制失败';
    }
  });

  // Delegated click handler for both scroll list/detail and mobile Folio buttons
  document.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const previewBtn = target.closest(
      '.btn-preview-attachment, .btn-open-doc-overlay'
    ) as HTMLElement | null;
    if (previewBtn) {
      e.preventDefault();
      const src = previewBtn.dataset.attachmentSrc || '';
      if (!src) return;
      await openModal({
        src,
        name: previewBtn.dataset.attachmentName || src.split('/').pop() || '附件',
        ext: previewBtn.dataset.attachmentExt || 'FILE',
        size: previewBtn.dataset.attachmentSize || '',
        kind: previewBtn.dataset.attachmentKind || 'text',
      });
      return;
    }

    const inlineCopyBtn = target.closest('.btn-copy-inline-code') as HTMLButtonElement | null;
    if (inlineCopyBtn) {
      e.preventDefault();
      const src = inlineCopyBtn.dataset.attachmentSrc || '';
      const name = inlineCopyBtn.dataset.attachmentName || '';
      const origLabel = inlineCopyBtn.textContent || '复制';
      inlineCopyBtn.textContent = '复制中…';
      try {
        let textToCopy = '';
        if (src) {
          const res = await fetch(
            `/api/media/preview?src=${encodeURIComponent(src)}&name=${encodeURIComponent(name)}`
          );
          const data = (await res.json()) as PreviewApiPayload;
          if (res.ok && data.ok && typeof data.fullText === 'string') {
            textToCopy = data.fullText;
          }
        }
        if (!textToCopy) {
          const card = inlineCopyBtn.closest('.rounded-md');
          textToCopy = card?.querySelector('.inline-code-preview')?.textContent || '';
        }
        await navigator.clipboard.writeText(textToCopy);
        inlineCopyBtn.textContent = '已复制';
      } catch {
        inlineCopyBtn.textContent = '失败';
      } finally {
        window.setTimeout(() => {
          inlineCopyBtn.textContent = origLabel;
        }, 1500);
      }
    }
  });
}
