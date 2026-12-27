/**
 * Unified Studio save-button UX:
 * 1. Dirty-state guard: save button is disabled when form has no unsaved changes.
 * 2. 3-state button lifecycle: idle -> 保存中… -> 已保存 ✓ -> idle (disabled until next edit).
 * 3. Stacked native Sonner-style Toast: up to 3 layered items with scale/Y-offset, hover expand & swipe-to-dismiss.
 */

interface ActiveToastEntry {
  el: HTMLDivElement;
  timer: number | null;
}

const MAX_STACKED_TOASTS = 3;
let toastStackEl: HTMLDivElement | null = null;
let isStackExpanded = false;
const activeToasts: ActiveToastEntry[] = [];

function positionToastStack(): void {
  if (!toastStackEl) return;
  const isDesktop = window.innerWidth >= 1024;
  const workspaceEl = isDesktop ? document.getElementById('studio-main-workspace') : null;
  const wsRect = workspaceEl ? workspaceEl.getBoundingClientRect() : null;

  if (isDesktop && wsRect && wsRect.width > 0) {
    toastStackEl.style.left = `${Math.round(wsRect.left + wsRect.width / 2)}px`;
    toastStackEl.style.top = '18px';
  } else {
    toastStackEl.style.left = '50%';
    toastStackEl.style.top = 'calc(14px + env(safe-area-inset-top, 0px))';
  }
}

function layoutToastStack(): void {
  activeToasts.forEach((entry, idx) => {
    const scale = isStackExpanded ? 1 : Math.max(0.85, 1 - idx * 0.05);
    const yOffset = isStackExpanded ? idx * 44 : idx * 10;
    const opacity = idx >= MAX_STACKED_TOASTS ? 0 : Math.max(0.55, 1 - idx * 0.18);
    entry.el.style.zIndex = String(95 - idx);
    entry.el.style.transform = `translate3d(-50%, ${yOffset}px, 0) scale(${scale})`;
    entry.el.style.opacity = String(opacity);
  });
}

function ensureToastStackEl(): HTMLDivElement {
  if (toastStackEl) return toastStackEl;
  const el = document.createElement('div');
  el.id = 'studio-action-toast';
  el.className = 'studio-toast-stack';
  el.setAttribute('aria-live', 'polite');
  el.addEventListener('mouseenter', () => {
    isStackExpanded = true;
    layoutToastStack();
  });
  el.addEventListener('mouseleave', () => {
    isStackExpanded = false;
    layoutToastStack();
  });
  document.body.appendChild(el);
  toastStackEl = el;
  return el;
}

function dismissToastEntry(entry: ActiveToastEntry, swipeY = -14): void {
  const idx = activeToasts.indexOf(entry);
  if (idx === -1) return;
  activeToasts.splice(idx, 1);
  if (entry.timer !== null) {
    window.clearTimeout(entry.timer);
    entry.timer = null;
  }
  entry.el.classList.remove('is-visible');
  entry.el.style.opacity = '0';
  entry.el.style.transform = `translate3d(-50%, ${swipeY}px, 0) scale(0.95)`;
  layoutToastStack();
  window.setTimeout(() => {
    entry.el.remove();
  }, 200);
}

function attachToastSwipe(entry: ActiveToastEntry): void {
  let startY = 0;
  let startTime = 0;
  let dragging = false;
  let dy = 0;

  entry.el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    startY = e.clientY;
    startTime = performance.now();
    dy = 0;
    entry.el.style.transition = 'none';
    entry.el.setPointerCapture?.(e.pointerId);
  });

  entry.el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dy = Math.min(12, e.clientY - startY);
    entry.el.style.transform = `translate3d(-50%, ${dy}px, 0)`;
    entry.el.style.opacity = String(Math.max(0.2, 1 - Math.abs(dy) / 64));
  });

  const finish = () => {
    if (!dragging) return;
    dragging = false;
    entry.el.style.transition = '';
    const velocity = Math.abs(dy) / Math.max(1, performance.now() - startTime);
    if (dy < -28 || (dy < -10 && velocity > 0.45)) {
      dismissToastEntry(entry, -40);
    } else {
      layoutToastStack();
    }
  };

  entry.el.addEventListener('pointerup', finish);
  entry.el.addEventListener('pointercancel', finish);
}

export function showStudioToast(
  message: string,
  opts?: { type?: 'success' | 'error'; anchor?: HTMLElement | null } | 'success' | 'error'
): void {
  const stack = ensureToastStackEl();
  positionToastStack();
  const type = typeof opts === 'string' ? opts : opts?.type || 'success';

  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  const icon = type === 'error' ? 'error' : 'check_circle';
  el.className = `studio-action-toast ${type === 'error' ? 'is-error' : 'is-success'}`;
  el.innerHTML = `<span class="material-symbols-outlined text-[15px] shrink-0" aria-hidden="true">${icon}</span><span>${String(
    message || ''
  )
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')}</span>`;

  // Start slightly above target for warm slide-in
  el.style.opacity = '0';
  el.style.transform = 'translate3d(-50%, -10px, 0) scale(0.96)';
  stack.prepend(el);

  const entry: ActiveToastEntry = { el, timer: null };
  activeToasts.unshift(entry);
  attachToastSwipe(entry);

  while (activeToasts.length > MAX_STACKED_TOASTS) {
    const oldest = activeToasts[activeToasts.length - 1];
    if (oldest) dismissToastEntry(oldest, 20);
  }

  requestAnimationFrame(() => {
    el.classList.add('is-visible');
    layoutToastStack();
  });

  entry.timer = window.setTimeout(
    () => dismissToastEntry(entry, -12),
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
