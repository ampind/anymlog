interface ProviderPresetItem {
  id: string;
  label: string;
  defaultBaseUrl: string;
  defaultModel: string;
}

export function initSetupWizard(): void {
  const form = document.getElementById('setup-wizard-form') as HTMLFormElement | null;
  if (!form) return;

  const providers: ProviderPresetItem[] = JSON.parse(form.dataset.providers || '[]');
  const i18nAll: Record<string, Record<string, string>> = JSON.parse(form.dataset.i18nAll || '{}');
  let selectedLocale = form.dataset.initialLocale || 'zh-CN';
  const errorBanner = document.getElementById('setup-error-banner');
  const siteUrlInput = document.getElementById('setup-site-url') as HTMLInputElement | null;
  const tzSelect = document.getElementById('setup-timezone') as HTMLSelectElement | null;

  function st(key: string): string {
    return i18nAll[selectedLocale]?.[key] || i18nAll['zh-CN']?.[key] || key;
  }

  function applySetupLocale(loc: string): void {
    if (!i18nAll[loc]) return;
    selectedLocale = loc;
    document.documentElement.lang = loc;
    document.documentElement.dataset.locale = loc;
    document.title = st('setup.pageTitle');
    document.querySelectorAll<HTMLElement>('[data-setup-i18n]').forEach((el) => {
      const k = el.dataset.setupI18n;
      if (k) el.textContent = st(k);
    });
    document.querySelectorAll<HTMLInputElement>('[data-setup-placeholder]').forEach((el) => {
      const k = el.dataset.setupPlaceholder;
      if (k) el.placeholder = st(k);
    });
    document.querySelectorAll<HTMLButtonElement>('.setup-locale-btn').forEach((btn) => {
      const isSelected = btn.dataset.setupLocale === loc;
      btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
      btn.className = isSelected
        ? 'setup-locale-btn h-10 sm:h-9 rounded-[6px] font-body text-[13px] whitespace-nowrap transition-all bg-surface-container-lowest border border-outline-variant text-primary font-medium shadow-[0_1px_2px_rgba(20,28,24,0.06)]'
        : 'setup-locale-btn h-10 sm:h-9 rounded-[6px] font-body text-[13px] whitespace-nowrap transition-all border border-transparent text-on-surface-variant hover:text-on-surface';
    });
  }

  document.querySelectorAll<HTMLButtonElement>('.setup-locale-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const loc = btn.dataset.setupLocale;
      if (loc) applySetupLocale(loc);
    });
  });

  // Prefer the real browser origin (handles reverse-proxy Host/HTTPS headers accurately)
  if (siteUrlInput && (!siteUrlInput.value || /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(siteUrlInput.value))) {
    if (window.location?.origin && window.location.origin !== 'null') {
      siteUrlInput.value = window.location.origin;
    }
  }
  const providerSelect = document.getElementById('setup-llm-provider') as HTMLSelectElement | null;
  const baseUrlInput = document.getElementById('setup-llm-baseurl') as HTMLInputElement | null;
  const modelInput = document.getElementById('setup-llm-model') as HTMLInputElement | null;
  const apiKeyInput = document.getElementById('setup-llm-apikey') as HTMLInputElement | null;
  const pwdInput = document.getElementById('setup-admin-password') as HTMLInputElement | null;
  const pwdConfirmInput = document.getElementById('setup-admin-password-confirm') as HTMLInputElement | null;
  const studioPathInput = document.getElementById('setup-studio-path') as HTMLInputElement | null;

  let currentStep = 1;

  // Auto-detect browser timezone
  try {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tzSelect && browserTz) {
      const exists = Array.from(tzSelect.options).some((o) => o.value === browserTz);
      if (!exists) {
        const opt = document.createElement('option');
        opt.value = browserTz;
        opt.textContent = browserTz;
        tzSelect.prepend(opt);
      }
      tzSelect.value = browserTz;
    }
  } catch (err) {
    void err;
  }

  function applyProviderPreset(id: string): void {
    const p = providers.find((item) => item.id === id) || providers[0];
    if (!p) return;
    if (baseUrlInput) baseUrlInput.value = p.defaultBaseUrl;
    if (modelInput) modelInput.value = p.defaultModel;
  }

  if (providerSelect && providers.length > 0) {
    applyProviderPreset(providerSelect.value || providers[0].id);
    providerSelect.addEventListener('change', () => applyProviderPreset(providerSelect.value));
  }

  function showError(msg: string): void {
    if (!errorBanner) return;
    errorBanner.textContent = msg;
    errorBanner.hidden = !msg;
  }

  function goToStep(step: number): void {
    showError('');
    currentStep = step;
    [1, 2, 3].forEach((n) => {
      const panel = document.getElementById(`setup-step-${n}`);
      if (panel) panel.hidden = n !== step;
    });

    document.querySelectorAll<HTMLButtonElement>('.setup-step-indicator').forEach((btn) => {
      const n = Number(btn.dataset.stepNav || 1);
      const dot = btn.querySelector('.setup-step-dot');
      const label = btn.querySelector('.setup-step-label');
      const isCurrent = n === step;
      const isDone = n < step;
      if (dot) {
        dot.className = isCurrent
          ? 'setup-step-dot w-6 h-6 rounded-full bg-primary text-on-primary font-mono text-[12px] flex items-center justify-center'
          : isDone
            ? 'setup-step-dot w-6 h-6 rounded-full bg-secondary-container text-primary font-mono text-[12px] flex items-center justify-center'
            : 'setup-step-dot w-6 h-6 rounded-full border border-outline-variant bg-surface-container-lowest text-on-surface-variant font-mono text-[12px] flex items-center justify-center';
      }
      if (label) {
        label.className = isCurrent
          ? 'setup-step-label font-body text-[13px] font-medium text-on-surface'
          : 'setup-step-label font-body text-[13px] text-on-surface-variant';
      }
    });
  }

  function validateStep2(): boolean {
    const pwd = pwdInput?.value || '';
    const confirm = pwdConfirmInput?.value || '';
    if (pwd.length < 8) {
      showError(st('setup.errPasswordShort'));
      pwdInput?.focus();
      return false;
    }
    if (pwd !== confirm) {
      showError(st('setup.errPasswordMismatch'));
      pwdConfirmInput?.focus();
      return false;
    }
    const seg = (studioPathInput?.value || 'studio').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(seg)) {
      showError(st('setup.errPathInvalid'));
      studioPathInput?.focus();
      return false;
    }
    return true;
  }

  document.getElementById('btn-setup-next-1')?.addEventListener('click', () => goToStep(2));
  document.getElementById('btn-setup-prev-2')?.addEventListener('click', () => goToStep(1));
  document.getElementById('btn-setup-next-2')?.addEventListener('click', () => {
    if (validateStep2()) goToStep(3);
  });
  document.getElementById('btn-setup-prev-3')?.addEventListener('click', () => goToStep(2));

  document.querySelectorAll<HTMLButtonElement>('.setup-step-indicator').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.stepNav || 1);
      if (target < currentStep) goToStep(target);
      else if (target === 2) goToStep(2);
      else if (target === 3 && validateStep2()) goToStep(3);
    });
  });

  document.getElementById('btn-setup-random-path')?.addEventListener('click', () => {
    const rand = Math.random().toString(36).slice(2, 6);
    if (studioPathInput) studioPathInput.value = `desk-${rand}`;
  });

  async function submitSetup(skipLlm: boolean): Promise<void> {
    if (!validateStep2()) {
      goToStep(2);
      return;
    }
    showError('');
    const btnFinish = document.getElementById('btn-setup-finish') as HTMLButtonElement | null;
    const btnSkip = document.getElementById('btn-setup-skip-finish') as HTMLButtonElement | null;
    if (btnFinish) btnFinish.disabled = true;
    if (btnSkip) btnSkip.disabled = true;

    try {
      const rawSeg = (studioPathInput?.value || 'studio').trim().replace(/^\/+|\/+$/g, '');
      const payload = {
        locale: selectedLocale,
        siteName: (document.getElementById('setup-site-name') as HTMLInputElement | null)?.value.trim() || 'AnyMlog',
        ownerName: (document.getElementById('setup-owner-name') as HTMLInputElement | null)?.value.trim() || 'AnyMlog',
        siteUrl: (document.getElementById('setup-site-url') as HTMLInputElement | null)?.value.trim() || '',
        timeZone: tzSelect?.value || '',
        contactEmail: (document.getElementById('setup-contact-email') as HTMLInputElement | null)?.value.trim() || '',
        adminPassword: pwdInput?.value || '',
        studioPath: `/${rawSeg || 'studio'}`,
        llm:
          !skipLlm && apiKeyInput?.value.trim()
            ? {
                provider: providerSelect?.value || 'custom_openai',
                baseUrl: baseUrlInput?.value.trim() || '',
                modelName: modelInput?.value.trim() || '',
                apiKey: apiKeyInput.value.trim(),
              }
            : null,
      };

      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showError(data.error || st('setup.errFailed'));
        return;
      }
      window.location.href = data.studioPath || '/studio';
    } catch {
      showError(st('setup.errNetwork'));
    } finally {
      if (btnFinish) btnFinish.disabled = false;
      if (btnSkip) btnSkip.disabled = false;
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void submitSetup(false);
  });
  document.getElementById('btn-setup-skip-finish')?.addEventListener('click', () => {
    void submitSetup(true);
  });
}
