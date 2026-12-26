import { showStudioToast } from './studio-save-feedback';

type LegalKey = 'privacyZh' | 'privacyEn' | 'termsZh' | 'termsEn';

const TEXTAREA_IDS: Record<LegalKey, string> = {
  privacyZh: 'site-legal-privacy-zh',
  privacyEn: 'site-legal-privacy-en',
  termsZh: 'site-legal-terms-zh',
  termsEn: 'site-legal-terms-en',
};

export function initStudioLegalEditor(onChanged: () => void): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.legal-doc-tab'));
  if (tabs.length === 0) return;

  let activeKey: LegalKey = 'privacyZh';
  let cachedDefaults: Record<LegalKey, string> | null = null;

  function switchLegalTab(key: LegalKey): void {
    activeKey = key;
    tabs.forEach((btn) => {
      const active = btn.dataset.legalTab === key;
      btn.classList.toggle('bg-secondary-container/70', active);
      btn.classList.toggle('text-primary', active);
      btn.classList.toggle('font-medium', active);
      btn.classList.toggle('text-on-surface-variant', !active);
    });
    (Object.keys(TEXTAREA_IDS) as LegalKey[]).forEach((k) => {
      const el = document.getElementById(TEXTAREA_IDS[k]);
      if (el) el.hidden = k !== key;
    });
  }

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.legalTab as LegalKey | undefined;
      if (k) switchLegalTab(k);
    });
  });

  document.getElementById('btn-legal-load-default')?.addEventListener('click', async () => {
    try {
      if (!cachedDefaults) {
        const res = await fetch('/api/studio/site');
        const data = await res.json();
        if (res.ok && data.ok && data.defaultLegalTemplates) {
          cachedDefaults = data.defaultLegalTemplates;
        }
      }
      const tpl = cachedDefaults?.[activeKey];
      const ta = document.getElementById(TEXTAREA_IDS[activeKey]) as HTMLTextAreaElement | null;
      if (ta && tpl) {
        ta.value = tpl;
        onChanged();
        showStudioToast('已载入内置默认模板，可自由修改后保存');
      }
    } catch {
      showStudioToast('载入默认模板失败', { type: 'error' });
    }
  });

  document.getElementById('btn-legal-clear-custom')?.addEventListener('click', () => {
    const ta = document.getElementById(TEXTAREA_IDS[activeKey]) as HTMLTextAreaElement | null;
    if (!ta) return;
    ta.value = '';
    onChanged();
    showStudioToast('已清空自定义内容，保存后将恢复使用内置默认模板');
  });
}
