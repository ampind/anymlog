/**
 * Mobile Visual Viewport & Soft-Keyboard Sync Engine
 * Keeps --app-vvh / --app-vv-top locked to the real visible viewport on iOS Safari/Chrome
 * and toggles data-keyboard-open on <html> when the soft keyboard shrinks the viewport.
 */
export function initMobileViewportEngine(): () => void {
  const rootEl = document.documentElement;
  let rafId = 0;
  let baselineHeight = window.innerHeight;

  function isEditableFocused(): boolean {
    const active = document.activeElement;
    if (!active) return false;
    const tag = active.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      (active as HTMLElement).isContentEditable
    );
  }

  let scrollIntoViewTimer = 0;

  function syncViewport() {
    rafId = 0;
    const isMobile = window.innerWidth < 1024;
    if (!isMobile) {
      rootEl.classList.remove('studio-mobile-shell-lock');
      rootEl.style.removeProperty('--app-vvh');
      rootEl.style.removeProperty('--app-vv-top');
      rootEl.dataset.keyboardOpen = 'false';
      return;
    }

    rootEl.classList.add('studio-mobile-shell-lock');
    if (window.scrollY !== 0) {
      window.scrollTo(0, 0);
    }

    const vv = window.visualViewport;
    const vvHeight = Math.round(vv?.height || window.innerHeight);
    const vvTop = Math.max(0, Math.round(vv?.offsetTop || 0));

    // Track largest observed viewport height in current orientation as baseline
    if (!isEditableFocused() && vvHeight > baselineHeight) {
      baselineHeight = vvHeight;
    }

    rootEl.style.setProperty('--app-vvh', `${vvHeight}px`);
    rootEl.style.setProperty('--app-vv-top', `${vvTop}px`);

    const focused = isEditableFocused();
    const vvVsWindowDelta = window.innerHeight - vvHeight;
    const baselineDelta = baselineHeight - vvHeight;
    // True soft keyboard either shrinks visualViewport relative to layout viewport (>120px)
    // OR shrinks height significantly while an editable control is actively focused.
    const keyboardOpen =
      vvVsWindowDelta > 120 || (focused && (baselineDelta > 120 || vvHeight <= 520));
    const prevKeyboardOpen = rootEl.dataset.keyboardOpen === 'true';
    rootEl.dataset.keyboardOpen = keyboardOpen ? 'true' : 'false';

    // When keyboard opens on an editable control, gently bring it into view inside its scroll container
    if (keyboardOpen && !prevKeyboardOpen && focused) {
      window.clearTimeout(scrollIntoViewTimer);
      scrollIntoViewTimer = window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        if (active && typeof active.scrollIntoView === 'function') {
          active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }, 90);
    }
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(syncViewport);
  }

  function handleOrientationChange() {
    baselineHeight = window.innerHeight;
    scheduleSync();
  }

  syncViewport();

  window.addEventListener('resize', scheduleSync, { passive: true });
  window.addEventListener('orientationchange', handleOrientationChange, { passive: true });
  window.addEventListener('focusin', scheduleSync, { passive: true });
  window.addEventListener('focusout', scheduleSync, { passive: true });
  window.visualViewport?.addEventListener('resize', scheduleSync, { passive: true });
  window.visualViewport?.addEventListener('scroll', scheduleSync, { passive: true });

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', scheduleSync);
    window.removeEventListener('orientationchange', handleOrientationChange);
    window.removeEventListener('focusin', scheduleSync);
    window.removeEventListener('focusout', scheduleSync);
    window.visualViewport?.removeEventListener('resize', scheduleSync);
    window.visualViewport?.removeEventListener('scroll', scheduleSync);
  };
}
