import { createDirtyButtonGuard, runSaveButtonAction, showStudioToast } from './studio-save-feedback';

interface StyleSuggestion {
  id: string;
  rule: string;
  evidence: string;
  postSlug: string;
  createdAt: string;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function initStudioStyleMemory(): void {
  const editor = document.getElementById('style-memory-editor') as HTMLTextAreaElement | null;
  const saveBtn = document.getElementById('btn-save-style-memory') as HTMLButtonElement | null;
  const feedbackEl = document.getElementById('style-memory-feedback');
  const suggWrap = document.getElementById('style-suggestions-wrap');
  const suggList = document.getElementById('style-suggestions-list');
  if (!editor || !saveBtn) return;

  const dirtyGuard = createDirtyButtonGuard(saveBtn, () => editor.value);
  editor.addEventListener('input', () => dirtyGuard.sync());

  function renderSuggestions(items: StyleSuggestion[]): void {
    if (!suggWrap || !suggList) return;
    if (!items || items.length === 0) {
      suggWrap.hidden = true;
      suggList.replaceChildren();
      return;
    }
    suggWrap.hidden = false;
    suggList.innerHTML = items
      .map(
        (item) => `
      <li class="rounded border border-outline-variant bg-surface-container-lowest p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="flex flex-col gap-0.5 min-w-0">
          <span class="font-body text-body-sm text-on-surface">${escapeHtml(item.rule)}</span>
          ${item.evidence ? `<span class="font-body text-label-md text-on-surface-variant">依据：${escapeHtml(item.evidence)}</span>` : ''}
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-style-action="dismiss" data-style-id="${escapeHtml(item.id)}" class="px-2.5 py-1 rounded border border-outline-variant text-on-surface-variant hover:text-on-surface font-body text-[12px]">忽略</button>
          <button type="button" data-style-action="approve" data-style-id="${escapeHtml(item.id)}" class="px-2.5 py-1 rounded bg-primary text-on-primary hover:opacity-90 font-body text-[12px]">采纳写入</button>
        </div>
      </li>`
      )
      .join('');
  }

  async function loadInitial(): Promise<void> {
    try {
      const res = await fetch('/api/studio/style-memory');
      const data = await res.json();
      if (!res.ok || !data.ok) return;
      editor!.value = data.memory || '';
      dirtyGuard.markClean();
      renderSuggestions(data.suggestions || []);
    } catch (err) {
      void err;
    }
  }

  suggList?.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-style-action]');
    if (!btn) return;
    const action = btn.dataset.styleAction as 'approve' | 'dismiss';
    const id = btn.dataset.styleId || '';
    if (!id) return;
    btn.disabled = true;
    try {
      const res = await fetch('/api/studio/style-memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || '操作失败');
      if (action === 'approve' && typeof data.memory === 'string') {
        editor.value = data.memory;
        dirtyGuard.markClean();
        showStudioToast('已采纳并写入个人文风记忆');
      } else {
        showStudioToast('已忽略该条建议');
      }
      renderSuggestions(data.suggestions || []);
    } catch (err: unknown) {
      showStudioToast((err as Error)?.message || '处理失败', { type: 'error' });
      btn.disabled = false;
    }
  });

  saveBtn.addEventListener('click', () => {
    void runSaveButtonAction(
      saveBtn,
      async () => {
        const res = await fetch('/api/studio/style-memory', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memory: editor.value }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) return { ok: false, message: data.error || '保存失败' };
        editor.value = data.memory || '';
        if (feedbackEl) feedbackEl.textContent = '已保存至 data/config/STYLE_MEMORY.md';
        return { ok: true, message: '个人文风记忆已保存' };
      },
      { onSuccess: () => dirtyGuard.markClean() }
    );
  });

  void loadInitial();
}
