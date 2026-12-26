/**
 * Unified Studio save-button UX:
 * 1. Dirty-state guard: save button is disabled when form has no unsaved changes.
 * 2. 3-state button lifecycle: idle -> 保存中… -> 已保存 ✓ -> idle (disabled until next edit).
 * 3. Responsive Toast: desktop anchored right beside the clicked button; mobile top-center.
 */

let toastEl: HTMLElement | null = null;
let toastTimer: number | null = null;

function ensureToastEl(): HTMLElement {
  if (toastEl) return toastEl;
  const el = document.createElement('div');
  el.id = 'studio-action-toast';
  el.hidden = true;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.className = 'studio-action-toast';
  document.body.appendChild(el);
  toastEl = el;
  return el;
}

export function showStudioToast(
  message: string,
  opts?: { type?: 'success' | 'error'; anchor?: HTMLElement | null } | 'success' | 'error'
): void {
  const el = ensureToastEl();
  const type = typeof opts === 'string' ? opts : opts?.type || 'success';

  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }

  const icon = type === 'error' ? 'error' : 'check_circle';
  el.className = `studio-action-toast ${type === 'error' ? 'is-error' : 'is-success'}`;
  el.innerHTML = `<span class="material-symbols-outlined text-[15px] shrink-0" aria-hidden="true">${icon}</span><span>${String(
    message || ''
  )
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')}</span>`;

  // Reset positioning before applying
  el.hidden = false;

  const isDesktop = window.innerWidth >= 1024;
  const workspaceEl = isDesktop ? document.getElementById('studio-main-workspace') : null;
  const wsRect = workspaceEl ? workspaceEl.getBoundingClientRect() : null;

  if (isDesktop && wsRect && wsRect.width > 0) {
    el.style.left = `${Math.round(wsRect.left + wsRect.width / 2)}px`;
    el.style.top = '18px';
    el.style.transform = 'translateX(-50%)';
  } else {
    el.style.left = '50%';
    el.style.top = 'calc(14px + env(safe-area-inset-top, 0px))';
    el.style.transform = 'translateX(-50%)';
  }

  requestAnimationFrame(() => {
    el.classList.add('is-visible');
  });

  toastTimer = window.setTimeout(
    () => {
      el.classList.remove('is-visible');
      window.setTimeout(() => {
        if (!el.classList.contains('is-visible')) el.hidden = true;
      }, 200);
    },
    type === 'error' ? 3800 : 2400
  );
}

export interface DirtyButtonGuard {
  sync: () => void;
  markClean: () => void;
  bindContainer: (container: HTMLElement | null) => void;
}

export function createDirtyButtonGuard(
  btn: HTMLButtonElement | null,
  getSnapshot: () => string,
  opts?: { isLocked?: () => boolean }
): DirtyButtonGuard {
  let savedSnapshot = getSnapshot();

  function sync() {
    if (!btn) return;
    const locked = Boolean(opts?.isLocked?.());
    const dirty = getSnapshot() !== savedSnapshot;
    btn.disabled = locked || !dirty;
  }

  function markClean() {
    savedSnapshot = getSnapshot();
    sync();
  }

  function bindContainer(container: HTMLElement | null) {
    if (!container) return;
    container.addEventListener('input', sync);
    container.addEventListener('change', sync);
  }

  sync();

  return { sync, markClean, bindContainer };
}

export function serializeFormFields(container: HTMLElement | null): string {
  if (!container) return '';
  const fields = Array.from(
    container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input:not([type="file"]):not([type="hidden"]), textarea, select'
    )
  );
  return JSON.stringify(
    fields.map((el) => {
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        return [el.id || el.name, el.checked];
      }
      return [el.id || el.name, el.value];
    })
  );
}

export async function runSaveButtonAction(
  btn: HTMLButtonElement | null,
  action: () => Promise<{ ok: boolean; message: string }>,
  opts?: {
    savingText?: string;
    doneText?: string;
    onSuccess?: () => void;
  }
): Promise<boolean> {
  const originalText = btn?.dataset.originalLabel || btn?.textContent?.trim() || '保存';
  if (btn) {
    btn.dataset.originalLabel = originalText;
    btn.disabled = true;
    btn.textContent = opts?.savingText || '保存中…';
  }

  try {
    const res = await action();
    if (res.ok) {
      if (btn) btn.textContent = opts?.doneText || '已保存 ✓';
      showStudioToast(res.message, { type: 'success', anchor: btn });
      opts?.onSuccess?.();
      window.setTimeout(() => {
        if (btn && btn.textContent === (opts?.doneText || '已保存 ✓')) {
          btn.textContent = originalText;
        }
      }, 1500);
      return true;
    }

    if (btn) {
      btn.textContent = originalText;
      btn.disabled = false;
    }
    showStudioToast(res.message || '保存失败', { type: 'error', anchor: btn });
    return false;
  } catch (err: unknown) {
    if (btn) {
      btn.textContent = originalText;
      btn.disabled = false;
    }
    showStudioToast((err as Error)?.message || '网络异常，请稍后重试', {
      type: 'error',
      anchor: btn,
    });
    return false;
  }
}
