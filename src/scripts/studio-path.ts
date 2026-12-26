import {
  createDirtyButtonGuard,
  runSaveButtonAction,
  serializeFormFields,
  showStudioToast,
} from './studio-save-feedback';

export function initStudioPath(): void {
  const form = document.getElementById('studio-path-form') as HTMLFormElement | null;
  const currentUrlEl = document.getElementById('current-studio-url-text');
  const copyBtn = document.getElementById('btn-copy-studio-url');
  const randomBtn = document.getElementById('btn-random-studio-path');
  const newPathInput = document.getElementById('studio-new-path-input') as HTMLInputElement | null;
  const previewEl = document.getElementById('studio-new-path-preview');
  const pwdInput = document.getElementById('studio-path-password-input') as HTMLInputElement | null;
  const feedbackEl = document.getElementById('studio-path-feedback');
  const saveBtn = document.getElementById('btn-save-studio-path') as HTMLButtonElement | null;

  if (!form || !newPathInput) return;
  const origin = currentUrlEl?.dataset.origin || window.location.origin;

  function setFeedback(text: string, isError = false) {
    if (!feedbackEl) return;
    feedbackEl.textContent = text;
    feedbackEl.className = isError
      ? 'font-body text-body-sm text-accent'
      : 'font-body text-body-sm text-primary';
  }

  function updatePreview() {
    const clean = newPathInput!.value.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    if (previewEl) {
      previewEl.textContent = `${origin}/${clean || 'studio'}`;
    }
  }

  const pathGuard = createDirtyButtonGuard(saveBtn, () => serializeFormFields(form));
  pathGuard.bindContainer(form);

  newPathInput.addEventListener('input', updatePreview);

  copyBtn?.addEventListener('click', async () => {
    const text = currentUrlEl?.textContent?.trim() || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showStudioToast('已复制当前后台地址', { anchor: copyBtn });
    } catch (err) {
      console.warn('Copy studio url failed:', err);
      showStudioToast('复制失败，请手动选中复制', { type: 'error', anchor: copyBtn });
    }
  });

  randomBtn?.addEventListener('click', () => {
    const bytes = new Uint8Array(4);
    window.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    newPathInput.value = `desk-${hex}`;
    updatePreview();
    pathGuard.sync();
    showStudioToast('已生成随机安全路径，输入当前密码后保存即可生效', { anchor: randomBtn });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawSeg = newPathInput.value.trim().replace(/^\/+|\/+$/g, '');
    const currentPassword = pwdInput?.value || '';
    if (!rawSeg) {
      showStudioToast('请输入新后台路径', { type: 'error', anchor: saveBtn });
      return;
    }
    if (!currentPassword) {
      showStudioToast('请输入当前管理员密码确认修改', { type: 'error', anchor: saveBtn });
      pwdInput?.focus();
      return;
    }

    await runSaveButtonAction(saveBtn, async () => {
      const res = await fetch('/api/studio/path', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newPath: `/${rawSeg}`,
          currentPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { ok: false, message: data.error || '更新失败' };
      }
      window.setTimeout(() => {
        window.location.href = data.redirectUrl || `${data.studioPath}?tab=view-studio-path`;
      }, 450);
      return { ok: true, message: `后台地址已更新为 ${data.studioPath}，正在跳转…` };
    });
  });
}
