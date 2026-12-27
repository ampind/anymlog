import { initStudioProseSettings } from './studio-prose-settings';
import { initStudioLegalEditor } from './studio-legal-editor';
import {
  createDirtyButtonGuard,
  runSaveButtonAction,
  serializeFormFields,
  showStudioToast,
} from './studio-save-feedback';

function rgbToHex(triple: string | undefined, fallback = '#163828'): string {
  if (!triple) return fallback;
  if (triple.startsWith('#')) return triple;
  const parts = triple.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return fallback;
  return (
    '#' +
    parts
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMiniPorchPreview(theme: any): string {
  const bg = rgbToHex(theme.tokens?.surface, '#FAF9F6');
  const card = rgbToHex(theme.tokens?.surfaceContainerLow, '#F4F3F1');
  const primary = rgbToHex(theme.tokens?.primary, '#163828');
  const accent = rgbToHex(theme.tokens?.accent, '#B84A39');
  const ink = rgbToHex(theme.tokens?.onSurface, '#1A1C1A');
  const border = rgbToHex(theme.tokens?.outlineVariant, '#C1C8C2');

  let inner = '';
  if (theme.porchLayout === 'split-editorial') {
    inner = `<div class="flex items-center gap-2 w-full px-3 pt-4">
      <div class="w-1/2 h-14 rounded-sm" style="background:${card};border:1px solid ${border};"></div>
      <div class="w-1/2 flex flex-col gap-1.5">
        <div class="w-8 h-1.5 rounded-full" style="background:${ink};opacity:0.85;"></div>
        <div class="w-full h-1 rounded-full" style="background:${ink};opacity:0.3;"></div>
        <div class="w-7 h-2 rounded-sm mt-1" style="background:${primary};"></div>
      </div>
    </div>`;
  } else if (theme.porchLayout === 'centered-card') {
    inner = `<div class="flex items-center justify-center w-full pt-3">
      <div class="w-24 py-2.5 px-3 rounded flex flex-col items-center gap-1.5" style="background:${card};border:1px solid ${border};">
        <div class="w-8 h-1.5 rounded-full" style="background:${ink};opacity:0.85;"></div>
        <div class="w-14 h-1 rounded-full" style="background:${ink};opacity:0.3;"></div>
        <div class="w-8 h-2 rounded-sm mt-0.5" style="background:${primary};"></div>
      </div>
    </div>`;
  } else if (theme.porchLayout === 'minimal-blank') {
    inner = `<div class="flex flex-col items-center justify-center gap-1.5 pt-4">
      <div class="w-9 h-1.5 rounded-full" style="background:${ink};opacity:0.9;"></div>
      <div class="w-16 h-1 rounded-full" style="background:${ink};opacity:0.25;"></div>
      <div class="w-9 h-2.5 rounded-sm mt-1" style="border:1px solid ${primary};"></div>
    </div>`;
  } else {
    inner = `<div class="flex flex-col items-center justify-center gap-1.5 pt-3">
      <div class="w-3 h-3 rounded-sm" style="background:${accent};"></div>
      <div class="w-10 h-1.5 rounded-full" style="background:${ink};opacity:0.85;"></div>
      <div class="w-16 h-1 rounded-full" style="background:${ink};opacity:0.3;"></div>
      <div class="w-9 h-2.5 rounded-sm mt-0.5" style="background:${primary};"></div>
    </div>`;
  }

  return `<div class="relative h-24 w-full border-b border-outline-variant/60 overflow-hidden" style="background:${bg};">
    <div class="absolute top-2 left-2.5 flex items-center gap-1">
      <span class="w-2 h-2 rounded-full border border-black/10" style="background:${bg};"></span>
      <span class="w-2 h-2 rounded-full" style="background:${primary};"></span>
      <span class="w-2 h-2 rounded-full" style="background:${accent};"></span>
    </div>
    ${inner}
  </div>`;
}

export function initStudioAppearance(): void {
  const section = document.getElementById('view-appearance');
  if (!section) return;

  const initial = JSON.parse(section.dataset.initialAppearance || '{}');
  let site: any = initial.site || {};
  let themes: Array<any> = Array.isArray(initial.themes) ? initial.themes : [];
  let pendingCoverUrl = '';

  const galleryEl = document.getElementById('theme-gallery-grid');
  const applyCopyChk = document.getElementById('chk-apply-theme-copy') as HTMLInputElement | null;
  const feedbackEl = document.getElementById('appearance-feedback');
  const siteFeedbackEl = document.getElementById('site-info-feedback');

  const tabVisualBtn = document.getElementById('btn-app-tab-visual');
  const tabProseBtn = document.getElementById('btn-app-tab-prose');
  const tabCssBtn = document.getElementById('btn-app-tab-css');
  const panelSite = document.getElementById('app-panel-site') as HTMLFormElement | null;
  const panelVisual = document.getElementById('app-panel-visual');
  const panelProse = document.getElementById('app-panel-prose');
  const panelCss = document.getElementById('app-panel-css') as HTMLFormElement | null;

  const readonlyBanner = document.getElementById('theme-builtin-readonly-banner');
  const visualForm = document.getElementById('theme-visual-form') as HTMLFormElement | null;
  const cssEditor = document.getElementById('theme-custom-css-editor') as HTMLTextAreaElement | null;
  const saveSiteBtn = document.getElementById('btn-save-site-config') as HTMLButtonElement | null;
  const saveVisualBtn = document.getElementById('btn-save-theme-visual') as HTMLButtonElement | null;
  const saveCssBtn = document.getElementById('btn-save-theme-css') as HTMLButtonElement | null;

  const siteGuard = createDirtyButtonGuard(saveSiteBtn, () =>
    JSON.stringify([serializeFormFields(panelSite), site.sealImage || null])
  );
  const visualGuard = createDirtyButtonGuard(
    saveVisualBtn,
    () => JSON.stringify([serializeFormFields(visualForm), pendingCoverUrl]),
    { isLocked: () => Boolean(getActiveTheme()?.builtIn) }
  );
  const cssGuard = createDirtyButtonGuard(
    saveCssBtn,
    () => cssEditor?.value || '',
    { isLocked: () => Boolean(getActiveTheme()?.builtIn) }
  );
  siteGuard.bindContainer(panelSite);
  initStudioLegalEditor(() => siteGuard.sync());
  visualGuard.bindContainer(visualForm);
  cssGuard.bindContainer(panelCss);

  const importInput = document.getElementById('theme-import-input') as HTMLInputElement | null;
  const sealFileInput = document.getElementById('site-seal-file-input') as HTMLInputElement | null;
  const coverFileInput = document.getElementById('theme-cover-file-input') as HTMLInputElement | null;

  function setFeedback(text: string, isError = false) {
    const cls = isError
      ? 'font-body text-body-sm text-accent'
      : 'font-body text-body-sm text-primary';
    if (feedbackEl) {
      feedbackEl.textContent = text;
      feedbackEl.className = cls;
    }
    if (siteFeedbackEl) {
      siteFeedbackEl.textContent = text;
      siteFeedbackEl.className = cls;
    }
  }

  function getActiveTheme(): any {
    return themes.find((t) => t.id === site.activeThemeId) || themes[0];
  }

  const SEG_TAB_ACTIVE =
    'px-gutter-md py-1.5 bg-primary text-surface font-body text-label-md font-medium transition-colors';
  const SEG_TAB_IDLE =
    'px-gutter-md py-1.5 bg-transparent text-on-surface-variant hover:text-primary font-body text-label-md transition-colors';

  function setSubTab(tab: 'visual' | 'prose' | 'css') {
    if (panelVisual) panelVisual.hidden = tab !== 'visual';
    if (panelProse) panelProse.hidden = tab !== 'prose';
    if (panelCss) panelCss.hidden = tab !== 'css';
    if (tabVisualBtn) tabVisualBtn.className = tab === 'visual' ? SEG_TAB_ACTIVE : SEG_TAB_IDLE;
    if (tabProseBtn) tabProseBtn.className = tab === 'prose' ? SEG_TAB_ACTIVE : SEG_TAB_IDLE;
    if (tabCssBtn) tabCssBtn.className = tab === 'css' ? SEG_TAB_ACTIVE : SEG_TAB_IDLE;
  }

  function setVal(id: string, val: string) {
    const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
    if (el) el.value = val ?? '';
  }

  function getVal(id: string): string {
    const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
    return el ? el.value : '';
  }

  function syncFaviconPreview() {
    const preview = document.getElementById('site-favicon-preview');
    const clearBtn = document.getElementById('btn-clear-seal-img');
    if (!preview) return;
    if (site.sealImage) {
      preview.innerHTML = `<img src="${escapeHtml(site.sealImage)}" alt="" class="w-full h-full object-cover" />`;
      if (clearBtn) clearBtn.hidden = false;
    } else {
      const ch = Array.from(getVal('site-seal-input') || site.sealText || '松')[0] || '松';
      preview.textContent = ch;
      if (clearBtn) clearBtn.hidden = true;
    }
  }

  function syncLocaleButtons(activeLoc: string) {
    document.querySelectorAll<HTMLButtonElement>('.site-locale-btn').forEach((btn) => {
      const isSelected = btn.dataset.siteLocale === activeLoc;
      btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
      btn.className = isSelected
        ? 'site-locale-btn h-8 px-2.5 sm:px-3 rounded-[6px] font-body text-[12.5px] whitespace-nowrap transition-all bg-surface-container-lowest border border-outline-variant text-primary font-medium shadow-[0_1px_2px_rgba(20,28,24,0.06)]'
        : 'site-locale-btn h-8 px-2.5 sm:px-3 rounded-[6px] font-body text-[12.5px] whitespace-nowrap transition-all border border-transparent text-on-surface-variant hover:text-on-surface';
    });
  }

  document.querySelectorAll<HTMLButtonElement>('.site-locale-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextLocale = btn.dataset.siteLocale;
      if (!nextLocale || nextLocale === (site.locale || 'zh-CN')) return;
      syncLocaleButtons(nextLocale);
      const __t = (window as unknown as { __t?: (k: string) => string }).__t || ((k: string) => k);
      if (siteFeedbackEl) siteFeedbackEl.textContent = __t('common.saving');
      try {
        const res = await fetch('/api/studio/site', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locale: nextLocale }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          syncLocaleButtons(site.locale || 'zh-CN');
          if (siteFeedbackEl) siteFeedbackEl.textContent = data.error || __t('common.failed');
          return;
        }
        site = data.site;
        if (siteFeedbackEl) siteFeedbackEl.textContent = __t('studio.localeSavedReload');
        setTimeout(() => {
          window.location.reload();
        }, 250);
      } catch {
        syncLocaleButtons(site.locale || 'zh-CN');
        if (siteFeedbackEl) siteFeedbackEl.textContent = __t('common.failed');
      }
    });
  });

  function populateSiteForm() {
    syncLocaleButtons(site.locale || 'zh-CN');
    setVal('site-name-input', site.siteName || '');
    setVal('site-owner-input', site.ownerName || '');
    setVal('site-seal-input', site.sealText || '松');
    setVal('site-footer-input', site.footerTagline || '');
    setVal('site-contact-email-input', site.contactEmail || '');
    setVal('site-seo-subtitle-input', site.seoSubtitle || '');
    setVal('site-seo-desc-input', site.seoDescription || '');
    const l = site.legal || {};
    setVal('site-legal-privacy-zh', l.privacyZh || '');
    setVal('site-legal-privacy-en', l.privacyEn || '');
    setVal('site-legal-terms-zh', l.termsZh || '');
    setVal('site-legal-terms-en', l.termsEn || '');
    const p = site.porch || {};
    setVal('porch-tagline', p.tagline || '');
    setVal('porch-enter-btn', p.enterButton || '');
    setVal('porch-verify-prompt', p.verifyPrompt || '');
    setVal('porch-verify-ph', p.verifyPlaceholder || '');
    setVal('porch-verify-btn', p.verifyButton || '');
    setVal('porch-knock-prompt', p.knockPrompt || '');
    setVal('porch-knock-btn', p.knockButton || '');
    setVal('porch-knock-retry', p.knockRetryLink || '');
    setVal('porch-knock-receipt', p.knockReceipt || '');
    setVal('porch-welcome-back', p.welcomeBack || '');
    setVal('porch-passcode-prompt', p.passcodePrompt || '');
    setVal('porch-passcode-ph', p.passcodePlaceholder || '');
    setVal('porch-passcode-btn', p.passcodeButton || '');
    syncFaviconPreview();
    siteGuard.markClean();
  }

  function populateThemeEditors() {
    const active = getActiveTheme();
    if (!active) return;
    const isBuiltIn = Boolean(active.builtIn);
    if (readonlyBanner) readonlyBanner.hidden = !isBuiltIn;

    setVal('theme-edit-name', active.name || '');
    setVal('theme-edit-desc', active.description || '');
    setVal('theme-edit-layout', active.porchLayout || 'classic-branch');
    setVal('theme-edit-scheme', active.colorScheme || 'light');
    setVal('theme-edit-font', active.fontDisplay || 'serif');
    setVal('theme-edit-radius', active.radius || 'soft');
    setVal('theme-color-surface', rgbToHex(active.tokens?.surface, '#FAF9F6'));
    setVal('theme-color-card', rgbToHex(active.tokens?.surfaceContainerLow, '#F4F3F1'));
    setVal('theme-color-primary', rgbToHex(active.tokens?.primary, '#163828'));
    setVal('theme-color-accent', rgbToHex(active.tokens?.accent, '#B84A39'));

    pendingCoverUrl = active.porchArt?.imageUrl || '';
    const coverLabel = document.getElementById('theme-cover-url-label');
    if (coverLabel) coverLabel.textContent = pendingCoverUrl || '默认杂志封面';
    if (cssEditor) {
      cssEditor.value = active.customCss || '';
      cssEditor.readOnly = isBuiltIn;
    }
    visualGuard.markClean();
    cssGuard.markClean();
  }

  async function activateTheme(id: string) {
    setFeedback('正在切换主题…');
    const res = await fetch(`/api/studio/themes/${encodeURIComponent(id)}/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applyCopyPresets: Boolean(applyCopyChk?.checked) }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setFeedback(data.error || '切换主题失败', true);
      return;
    }
    const applyState = () => {
      site = data.site;
      renderGallery();
      populateSiteForm();
      populateThemeEditors();
    };
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduceMotion && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(() => applyState());
    } else {
      applyState();
    }
    setFeedback(`已启用「${data.activeTheme?.name || id}」，前台页面已生效`);
  }

  async function cloneActiveTheme() {
    const active = getActiveTheme();
    if (!active) return;
    setFeedback('正在克隆当前主题…');
    const res = await fetch('/api/studio/themes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseThemeId: active.id }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setFeedback(data.error || '克隆失败', true);
      return;
    }
    themes = data.themes || themes;
    await activateTheme(data.theme.id);
  }

  async function deleteTheme(id: string, name: string) {
    if (!confirm(`确认删除自定义主题「${name}」？`)) return;
    const res = await fetch(`/api/studio/themes/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setFeedback(data.error || '删除失败', true);
      return;
    }
    themes = data.themes || themes;
    site.activeThemeId = data.activeThemeId || 'song-ink';
    renderGallery();
    populateThemeEditors();
    setFeedback(`已删除主题「${name}」`);
  }

  function renderGallery() {
    if (!galleryEl) return;
    galleryEl.replaceChildren();
    for (const theme of themes) {
      const isActive = theme.id === site.activeThemeId;
      const card = document.createElement('div');
      card.className = isActive
        ? 'rounded-md border-2 border-primary bg-surface-container-lowest overflow-hidden flex flex-col justify-between'
        : 'rounded-md border border-outline-variant bg-surface-container-lowest overflow-hidden flex flex-col justify-between hover:border-primary/60 transition-colors';

      const badge = isActive
        ? `<span class="px-1.5 py-0.5 rounded-sm bg-secondary-container text-primary font-body text-[11px] shrink-0">当前生效</span>`
        : theme.builtIn
          ? `<span class="px-1.5 py-0.5 rounded-sm bg-surface-container text-on-surface-variant font-body text-[11px] shrink-0">内置</span>`
          : `<span class="px-1.5 py-0.5 rounded-sm bg-surface-container text-primary font-body text-[11px] shrink-0">自定义</span>`;

      const actionsHtml = isActive
        ? `<span class="flex-1 h-8 rounded bg-primary text-on-primary font-body text-label-md inline-flex items-center justify-center">使用中</span>
           <a href="/api/studio/themes/${encodeURIComponent(theme.id)}?export=1" class="h-8 px-2.5 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:border-primary hover:text-primary inline-flex items-center justify-center">导出</a>`
        : `<a href="/?previewTheme=${encodeURIComponent(theme.id)}" target="_blank" rel="noopener" class="flex-1 h-8 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:border-primary hover:text-primary inline-flex items-center justify-center">预览</a>
           <button type="button" data-activate-id="${escapeHtml(theme.id)}" class="btn-activate-theme flex-1 h-8 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors">启用</button>
           ${!theme.builtIn ? `<button type="button" data-delete-id="${escapeHtml(theme.id)}" data-delete-name="${escapeHtml(theme.name)}" class="btn-delete-theme h-8 px-2 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:border-accent hover:text-accent transition-colors">删</button>` : ''}`;

      card.innerHTML = `${renderMiniPorchPreview(theme)}
        <div class="p-gutter-md flex-1 flex flex-col justify-between gap-gutter-sm">
          <div class="flex flex-col gap-1">
            <div class="flex items-center justify-between gap-2">
              <span class="font-headline text-title-md text-on-surface truncate">${escapeHtml(theme.name)}</span>
              ${badge}
            </div>
            <p class="font-body text-[12px] text-on-surface-variant leading-relaxed line-clamp-2">${escapeHtml(theme.description)}</p>
          </div>
          <div class="flex items-center gap-1.5 pt-1">${actionsHtml}</div>
        </div>`;

      galleryEl.appendChild(card);
    }

    galleryEl.querySelectorAll<HTMLButtonElement>('.btn-activate-theme').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.activateId) {
          void activateTheme(btn.dataset.activateId);
        }
      });
    });
    galleryEl.querySelectorAll<HTMLButtonElement>('.btn-delete-theme').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.deleteId) void deleteTheme(btn.dataset.deleteId, btn.dataset.deleteName || '');
      });
    });
  }

  tabVisualBtn?.addEventListener('click', () => setSubTab('visual'));
  tabProseBtn?.addEventListener('click', () => setSubTab('prose'));
  tabCssBtn?.addEventListener('click', () => setSubTab('css'));

  document.getElementById('site-seal-input')?.addEventListener('input', syncFaviconPreview);
  document.getElementById('btn-clone-theme')?.addEventListener('click', () => void cloneActiveTheme());
  document.getElementById('btn-clone-from-visual')?.addEventListener('click', () => void cloneActiveTheme());

  document.getElementById('btn-import-theme')?.addEventListener('click', () => importInput?.click());
  importInput?.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = await fetch('/api/studio/themes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: parsed }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || '导入失败');
      themes = data.themes || themes;
      renderGallery();
      setFeedback(`已导入主题「${data.theme.name}」`);
    } catch (err: unknown) {
      setFeedback((err as Error)?.message || '主题包 JSON 格式无效', true);
    } finally {
      importInput.value = '';
    }
  });

  document.getElementById('btn-upload-seal')?.addEventListener('click', () => sealFileInput?.click());
  sealFileInput?.addEventListener('change', async () => {
    const file = sealFileInput.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('files', file);
    const res = await fetch('/api/studio/media/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.ok && data.media?.[0]?.src) {
      site.sealImage = data.media[0].src;
      syncFaviconPreview();
      siteGuard.sync();
      showStudioToast('图标已上传，点击「保存全部设置」生效', { anchor: saveSiteBtn });
    } else {
      showStudioToast(data.error || '上传图标失败', { type: 'error', anchor: saveSiteBtn });
    }
    sealFileInput.value = '';
  });
  document.getElementById('btn-clear-seal-img')?.addEventListener('click', () => {
    site.sealImage = null;
    syncFaviconPreview();
    siteGuard.sync();
  });

  document.getElementById('btn-upload-theme-cover')?.addEventListener('click', () => coverFileInput?.click());
  coverFileInput?.addEventListener('change', async () => {
    const file = coverFileInput.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('files', file);
    const res = await fetch('/api/studio/media/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.ok && data.media?.[0]?.src) {
      pendingCoverUrl = data.media[0].src;
      const lbl = document.getElementById('theme-cover-url-label');
      if (lbl) lbl.textContent = pendingCoverUrl;
      setFeedback('封面图已上传，点击「保存主题视觉」即可应用');
    }
    coverFileInput.value = '';
  });

  document.getElementById('btn-reset-porch-copy')?.addEventListener('click', async (e) => {
    const anchor = e.currentTarget as HTMLElement;
    const active = getActiveTheme();
    const loc = (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ || site.locale || 'zh-CN';
    let nextPorch = active?.copyPresets ? { ...active.copyPresets } : {};
    let nextFooter = loc === 'en' ? 'Notes, thoughts, and quiet days' : loc === 'zh-TW' ? '記錄日常與思考' : '记录日常与思考';
    try {
      const res = await fetch('/api/studio/site');
      const data = await res.json();
      if (res.ok && data?.ok) {
        if (data.defaultPorchCopy) nextPorch = data.defaultPorchCopy;
        if (typeof data.defaultFooterTagline === 'string') nextFooter = data.defaultFooterTagline;
      }
    } catch {
      // Fallback to theme presets
    }
    site.porch = { ...site.porch, ...nextPorch };
    site.footerTagline = nextFooter;
    setVal('site-footer-input', site.footerTagline);
    const p = site.porch || {};
    setVal('porch-tagline', p.tagline || '');
    setVal('porch-enter-btn', p.enterButton || '');
    setVal('porch-verify-prompt', p.verifyPrompt || '');
    setVal('porch-verify-ph', p.verifyPlaceholder || '');
    setVal('porch-verify-btn', p.verifyButton || '');
    setVal('porch-knock-prompt', p.knockPrompt || '');
    setVal('porch-knock-btn', p.knockButton || '');
    setVal('porch-knock-retry', p.knockRetryLink || '');
    setVal('porch-knock-receipt', p.knockReceipt || '');
    setVal('porch-welcome-back', p.welcomeBack || '');
    setVal('porch-passcode-prompt', p.passcodePrompt || '');
    setVal('porch-passcode-ph', p.passcodePlaceholder || '');
    setVal('porch-passcode-btn', p.passcodeButton || '');
    siteGuard.sync();
    const toastMsg =
      loc === 'en'
        ? 'Default copy filled in — click Save to apply'
        : loc === 'zh-TW'
          ? '已填入預設文案，點擊儲存即可生效'
          : '已填入默认文案，点击保存即可生效';
    showStudioToast(toastMsg, { anchor });
  });

  panelSite?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      locale: site.locale || 'zh-CN',
      siteName: getVal('site-name-input'),
      ownerName: getVal('site-owner-input'),
      sealText: getVal('site-seal-input'),
      sealImage: site.sealImage || null,
      footerTagline: getVal('site-footer-input'),
      contactEmail: getVal('site-contact-email-input'),
      seoSubtitle: getVal('site-seo-subtitle-input'),
      seoDescription: getVal('site-seo-desc-input'),
      legal: {
        privacyZh: getVal('site-legal-privacy-zh'),
        privacyEn: getVal('site-legal-privacy-en'),
        termsZh: getVal('site-legal-terms-zh'),
        termsEn: getVal('site-legal-terms-en'),
      },
      porch: {
        tagline: getVal('porch-tagline'),
        enterButton: getVal('porch-enter-btn'),
        verifyPrompt: getVal('porch-verify-prompt'),
        verifyPlaceholder: getVal('porch-verify-ph'),
        verifyButton: getVal('porch-verify-btn'),
        knockPrompt: getVal('porch-knock-prompt'),
        knockButton: getVal('porch-knock-btn'),
        knockRetryLink: getVal('porch-knock-retry'),
        knockReceipt: getVal('porch-knock-receipt'),
        welcomeBack: getVal('porch-welcome-back'),
        passcodePrompt: getVal('porch-passcode-prompt'),
        passcodePlaceholder: getVal('porch-passcode-ph'),
        passcodeButton: getVal('porch-passcode-btn'),
      },
    };
    await runSaveButtonAction(
      saveSiteBtn,
      async () => {
        const res = await fetch('/api/studio/site', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.error || '保存失败' };
        }
        site = data.site;
        return { ok: true, message: '站点信息已保存' };
      },
      { onSuccess: () => populateSiteForm() }
    );
  });

  visualForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const active = getActiveTheme();
    if (!active || active.builtIn) return;
    await runSaveButtonAction(
      saveVisualBtn,
      async () => {
        const res = await fetch(`/api/studio/themes/${encodeURIComponent(active.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: getVal('theme-edit-name'),
            description: getVal('theme-edit-desc'),
            porchLayout: getVal('theme-edit-layout'),
            colorScheme: getVal('theme-edit-scheme'),
            fontDisplay: getVal('theme-edit-font'),
            radius: getVal('theme-edit-radius'),
            porchArt: {
              mode: getVal('theme-edit-layout') === 'classic-branch' ? 'branch-svg' : pendingCoverUrl ? 'image' : 'none',
              ...(pendingCoverUrl ? { imageUrl: pendingCoverUrl } : {}),
            },
            tokens: {
              surface: getVal('theme-color-surface'),
              surfaceContainerLow: getVal('theme-color-card'),
              primary: getVal('theme-color-primary'),
              accent: getVal('theme-color-accent'),
            },
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.error || '保存主题失败' };
        }
        themes = data.themes || themes;
        renderGallery();
        return { ok: true, message: '主题视觉已保存' };
      },
      { onSuccess: () => populateThemeEditors() }
    );
  });

  panelCss?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const active = getActiveTheme();
    if (!active || active.builtIn) return;
    await runSaveButtonAction(
      saveCssBtn,
      async () => {
        const res = await fetch(`/api/studio/themes/${encodeURIComponent(active.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customCss: cssEditor?.value || '' }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.error || '保存失败' };
        }
        themes = data.themes || themes;
        return { ok: true, message: '自定义 CSS 已保存' };
      },
      { onSuccess: () => populateThemeEditors() }
    );
  });

  const proseCtrl = initStudioProseSettings({
    getSite: () => site,
    setSite: (next) => {
      site = next;
    },
    setFeedback,
  });

  renderGallery();
  populateSiteForm();
  populateThemeEditors();
  proseCtrl.syncFromSite();
  setSubTab('prose');
}
