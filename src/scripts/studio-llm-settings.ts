/**
 * 书斋后台「LLM 与联网查证设置」交互模块
 * - 支持 13 家英文服务商独立加密配置回显（Base URL / API Key / 模型名 / 上下文长度）
 * - 支持按当前所选服务商按需解密预览 API Key、连通性探测与加密保存
 */
import {
  createDirtyButtonGuard,
  runSaveButtonAction,
  serializeFormFields,
} from './studio-save-feedback';

export function initStudioLlmSettings(params: {
  providerDefaults: Record<string, { baseUrl: string; defaultModel: string; defaultContextLength: string }>;
  initialProviderProfiles: Record<
    string,
    { baseUrl: string; maskedApiKey: string; modelName: string; contextLength: string }
  >;
}) {
  const { providerDefaults } = params;
  let providerProfiles = { ...params.initialProviderProfiles };

  const providerSelect = document.getElementById('llm-provider') as HTMLSelectElement | null;
  const baseUrlInput = document.getElementById('llm-base-url') as HTMLInputElement | null;
  const llmKeyInput = document.getElementById('llm-api-key') as HTMLInputElement | null;
  const modelNameInput = document.getElementById('llm-model-name') as HTMLInputElement | null;
  const contextLenSelect = document.getElementById('llm-context-len') as HTMLSelectElement | null;
  const webToggle = document.getElementById('btn-web-search-toggle');
  const searchProviderSelect = document.getElementById('search-provider') as HTMLSelectElement | null;
  const searchKeyInput = document.getElementById('search-api-key') as HTMLInputElement | null;

  providerSelect?.addEventListener('change', () => {
    const key = providerSelect.value;
    const prof = providerProfiles[key];
    const preset = providerDefaults[key];
    if (baseUrlInput) baseUrlInput.value = prof?.baseUrl || preset?.baseUrl || '';
    if (modelNameInput) modelNameInput.value = prof?.modelName || preset?.defaultModel || '';
    if (contextLenSelect) {
      contextLenSelect.value = prof?.contextLength || preset?.defaultContextLength || '128K';
    }
    if (llmKeyInput) {
      llmKeyInput.type = 'password';
      llmKeyInput.value = prof?.maskedApiKey || '';
      const eyeIcon = document.querySelector('[data-toggle-target="llm-api-key"] span');
      if (eyeIcon) eyeIcon.textContent = 'visibility';
    }
  });

  document.querySelectorAll<HTMLElement>('.btn-toggle-eye').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.toggleTarget || '';
      const keyField = btn.dataset.keyField || '';
      const input = document.getElementById(targetId) as HTMLInputElement | null;
      if (!input) return;

      const isPwd = input.type === 'password';
      if (isPwd && input.value.includes('••••')) {
        const qs =
          keyField === 'apiKey' && providerSelect?.value
            ? `?reveal=1&provider=${encodeURIComponent(providerSelect.value)}`
            : '?reveal=1';
        const res = await fetch(`/api/studio/settings${qs}`);
        const data = await res.json();
        if (res.ok && data.ok && data.settings?.[keyField]) {
          input.value = data.settings[keyField];
        }
      }
      input.type = isPwd ? 'text' : 'password';
      const icon = btn.querySelector('span');
      if (icon) icon.textContent = isPwd ? 'visibility_off' : 'visibility';
    });
  });

  webToggle?.addEventListener('click', () => {
    const next = webToggle.getAttribute('aria-checked') !== 'true';
    webToggle.setAttribute('aria-checked', String(next));
    webToggle.classList.toggle('bg-primary', next);
    webToggle.classList.toggle('bg-outline-variant', !next);
    const knob = webToggle.querySelector('span');
    knob?.classList.toggle('translate-x-6', next);
    knob?.classList.toggle('translate-x-1', !next);
  });

  document.getElementById('btn-test-llm')?.addEventListener('click', async () => {
    const st = document.getElementById('llm-test-status');
    if (st) {
      st.textContent = '正在探测连接…';
      st.className = 'font-body text-label-md text-on-surface-variant';
    }
    const res = await fetch('/api/studio/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target: 'llm',
        provider: providerSelect?.value,
        baseUrl: baseUrlInput?.value,
        apiKey: llmKeyInput?.value,
        modelName: modelNameInput?.value,
      }),
    });
    const data = await res.json();
    if (st) {
      st.textContent = res.ok && data.ok ? data.message : data.error || '连接失败';
      st.className = `font-body text-label-md ${res.ok && data.ok ? 'text-primary' : 'text-accent'}`;
    }
  });

  const llmForm = document.getElementById('llm-settings-form') as HTMLFormElement | null;
  const llmSaveBtn = llmForm?.querySelector<HTMLButtonElement>('button[type="submit"]') || null;
  const llmGuard = createDirtyButtonGuard(llmSaveBtn, () => serializeFormFields(llmForm));
  llmGuard.bindContainer(llmForm);

  llmForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveSt = document.getElementById('llm-save-status');
    await runSaveButtonAction(
      llmSaveBtn,
      async () => {
        const res = await fetch('/api/studio/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: providerSelect?.value,
            baseUrl: baseUrlInput?.value,
            apiKey: llmKeyInput?.value,
            modelName: modelNameInput?.value,
            contextLength: contextLenSelect?.value,
            multimodal: {
              image: (document.getElementById('mm-image') as HTMLInputElement)?.checked ?? true,
              video: (document.getElementById('mm-video') as HTMLInputElement)?.checked ?? true,
              audio: (document.getElementById('mm-audio') as HTMLInputElement)?.checked ?? false,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.error || '保存失败' };
        }
        if (data.settings?.providerProfiles) {
          providerProfiles = data.settings.providerProfiles;
          if (llmKeyInput) {
            llmKeyInput.type = 'password';
            llmKeyInput.value = data.settings.maskedApiKey || '';
          }
        }
        if (saveSt) saveSt.textContent = '';
        return { ok: true, message: '模型设置已加密保存' };
      },
      { onSuccess: () => llmGuard.markClean() }
    );
  });

  document.getElementById('btn-test-search')?.addEventListener('click', async () => {
    const st = document.getElementById('search-test-status');
    if (st) {
      st.textContent = '正在测试检索…';
      st.className = 'font-body text-label-md text-on-surface-variant';
    }
    const res = await fetch('/api/studio/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target: 'search',
        searchProvider: searchProviderSelect?.value,
        searchApiKey: searchKeyInput?.value,
      }),
    });
    const data = await res.json();
    if (st) {
      st.textContent = res.ok && data.ok ? data.message : data.error || '连接失败';
      st.className = `font-body text-label-md ${res.ok && data.ok ? 'text-primary' : 'text-accent'}`;
    }
  });

  const webForm = document.getElementById('web-search-form') as HTMLFormElement | null;
  const webSaveBtn = webForm?.querySelector<HTMLButtonElement>('button[type="submit"]') || null;
  const webGuard = createDirtyButtonGuard(webSaveBtn, () =>
    JSON.stringify([serializeFormFields(webForm), webToggle?.getAttribute('aria-checked') === 'true'])
  );
  webGuard.bindContainer(webForm);
  webToggle?.addEventListener('click', () => window.setTimeout(() => webGuard.sync(), 0));

  webForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveSt = document.getElementById('search-save-status');
    const enabled = webToggle?.getAttribute('aria-checked') === 'true';
    await runSaveButtonAction(
      webSaveBtn,
      async () => {
        const res = await fetch('/api/studio/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            webSearch: {
              enabled,
              provider: searchProviderSelect?.value,
              apiKey: searchKeyInput?.value,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.error || '保存失败' };
        }
        if (saveSt) saveSt.textContent = '';
        return { ok: true, message: '联网搜索设置已保存' };
      },
      { onSuccess: () => webGuard.markClean() }
    );
  });
}
