import type { SiteConfig } from '../lib/storage/site-config-repo';
import { initStudioLegalEditor } from './studio-legal-editor';
import {
  createDirtyButtonGuard,
  runSaveButtonAction,
  serializeFormFields,
  showStudioToast,
} from './studio-save-feedback';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setVal(id: string, val: string) {
  const el = document.getElementById(id) as
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement
    | null;
  if (el) el.value = val ?? '';
}

function getVal(id: string): string {
  const el = document.getElementById(id) as
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement
    | null;
  return el ? el.value : '';
}

export function initStudioSiteInfo(initialSite: SiteConfig): void {
  const panelSite = document.getElementById('app-panel-site') as HTMLFormElement | null;
  if (!panelSite) return;

  let site: SiteConfig = { ...initialSite };
  const siteFeedbackEl = document.getElementById('site-info-feedback');
  const saveSiteBtn = document.getElementById('btn-save-site-info') as HTMLButtonElement | null;
  const sealFileInput = document.getElementById('site-seal-file-input') as HTMLInputElement | null;

  const siteGuard = createDirtyButtonGuard(saveSiteBtn, () =>
    JSON.stringify({
      fields: serializeFormFields(panelSite),
      sealImage: site.sealImage || null,
    })
  );
  siteGuard.bindContainer(panelSite);

  function syncFaviconPreview() {
    const preview = document.getElementById('site-favicon-preview');
    const clearBtn = document.getElementById('btn-clear-seal-img');
    if (!preview) return;
    if (site.sealImage) {
      preview.innerHTML = `<img src="${escapeHtml(site.sealImage)}" alt="" class="w-full h-full object-cover" />`;
      if (clearBtn) clearBtn.hidden = false;
    } else {
      const ch = Array.from(getVal('site-seal-input') || site.sealText || 'A')[0] || 'A';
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

  function populateSiteForm() {
    syncLocaleButtons(site.locale || 'zh-CN');
    setVal('site-name-input', site.siteName || '');
    setVal('site-owner-input', site.ownerName || '');
    setVal('site-seal-input', site.sealText || 'A');
    setVal('site-footer-input', site.footerTagline || '');
    setVal('site-contact-email-input', site.contactEmail || '');
    setVal('site-seo-subtitle-input', site.seoSubtitle || '');
    setVal('site-seo-desc-input', site.seoDescription || '');
    const l = site.legal || { privacyZh: '', privacyEn: '', termsZh: '', termsEn: '' };
    setVal('site-legal-privacy-zh', l.privacyZh || '');
    setVal('site-legal-privacy-en', l.privacyEn || '');
    setVal('site-legal-terms-zh', l.termsZh || '');
    setVal('site-legal-terms-en', l.termsEn || '');
    const p = site.porch;
    setVal('porch-tagline', p?.tagline || '');
    setVal('porch-enter-btn', p?.enterButton || '');
    setVal('porch-verify-prompt', p?.verifyPrompt || '');
    setVal('porch-verify-ph', p?.verifyPlaceholder || '');
    setVal('porch-verify-btn', p?.verifyButton || '');
    setVal('porch-knock-prompt', p?.knockPrompt || '');
    setVal('porch-knock-btn', p?.knockButton || '');
    setVal('porch-knock-retry', p?.knockRetryLink || '');
    setVal('porch-knock-receipt', p?.knockReceipt || '');
    setVal('porch-welcome-back', p?.welcomeBack || '');
    setVal('porch-passcode-prompt', p?.passcodePrompt || '');
    setVal('porch-passcode-ph', p?.passcodePlaceholder || '');
    setVal('porch-passcode-btn', p?.passcodeButton || '');
    syncFaviconPreview();
    siteGuard.markClean();
  }

  // Locale segmented switcher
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
        window.setTimeout(() => window.location.reload(), 250);
      } catch {
        syncLocaleButtons(site.locale || 'zh-CN');
        if (siteFeedbackEl) siteFeedbackEl.textContent = __t('common.failed');
      }
    });
  });

  // Seal & custom favicon upload
  document.getElementById('site-seal-input')?.addEventListener('input', syncFaviconPreview);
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

  // Reset welcome copy to locale defaults
  document.getElementById('btn-reset-porch-copy')?.addEventListener('click', async (e) => {
    const anchor = e.currentTarget as HTMLElement;
    const loc =
      (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ ||
      site.locale ||
      'zh-CN';
    let nextPorch = { ...site.porch };
    let nextFooter =
      loc === 'en'
        ? 'Notes, thoughts, and quiet days'
        : loc === 'zh-TW'
          ? '記錄日常與思考'
          : '记录日常与思考';
    try {
      const res = await fetch('/api/studio/site');
      const data = await res.json();
      if (res.ok && data?.ok) {
        if (data.defaultPorchCopy) nextPorch = data.defaultPorchCopy;
        if (typeof data.defaultFooterTagline === 'string') nextFooter = data.defaultFooterTagline;
      }
    } catch {
      // keep fallback
    }
    site.porch = { ...site.porch, ...nextPorch };
    site.footerTagline = nextFooter;
    setVal('site-footer-input', site.footerTagline);
    setVal('porch-tagline', site.porch.tagline || '');
    setVal('porch-enter-btn', site.porch.enterButton || '');
    setVal('porch-verify-prompt', site.porch.verifyPrompt || '');
    setVal('porch-verify-ph', site.porch.verifyPlaceholder || '');
    setVal('porch-verify-btn', site.porch.verifyButton || '');
    setVal('porch-knock-prompt', site.porch.knockPrompt || '');
    setVal('porch-knock-btn', site.porch.knockButton || '');
    setVal('porch-knock-retry', site.porch.knockRetryLink || '');
    setVal('porch-knock-receipt', site.porch.knockReceipt || '');
    setVal('porch-welcome-back', site.porch.welcomeBack || '');
    setVal('porch-passcode-prompt', site.porch.passcodePrompt || '');
    setVal('porch-passcode-ph', site.porch.passcodePlaceholder || '');
    setVal('porch-passcode-btn', site.porch.passcodeButton || '');
    siteGuard.sync();
    const toastMsg =
      loc === 'en'
        ? 'Default copy filled in — click Save to apply'
        : loc === 'zh-TW'
          ? '已填入預設文案，點擊儲存即可生效'
          : '已填入默认文案，点击保存即可生效';
    showStudioToast(toastMsg, { anchor });
  });

  // Save Site Info form
  panelSite.addEventListener('submit', async (e) => {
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

  populateSiteForm();
  initStudioLegalEditor(() => siteGuard.sync());
}
