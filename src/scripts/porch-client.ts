import {
  createPorchPowSolver,
  initPorchMagnets,
  runPorchBlurText,
  type BlurSegment,
} from './porch-effects';

export function initPorchClient(): void {
  const scene = document.getElementById('porch-scene');
  const root = document.getElementById('porch-root');
  const anchor = document.getElementById('porch-anchor');
  const stage = document.getElementById('porch-stage');
  const sealEl = document.getElementById('porch-seal');
  const titleEl = document.getElementById('porch-title');
  const epigraphEl = document.getElementById('porch-epigraph');
  const enterWrapEl = document.getElementById('porch-enter-wrap');
  if (!scene || !root || !anchor || !stage) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const accessMode = (root.dataset.accessMode || 'whitelist') as 'whitelist' | 'passcode' | 'open';
  const porchLayout = root.dataset.porchLayout || 'classic-branch';
  const porchEntrance = root.dataset.porchEntrance || 'ink-blur';
  const epigraphText = root.dataset.epigraph || epigraphEl?.textContent?.trim() || '把散落的日子收进时间线里，只与故人闲话。';
  const welcomeTemplate = root.dataset.welcomeTemplate || '久违了，{name}。门内茶已温好。';
  const hasActivePass = root.dataset.hasActivePass === 'true';
  const rememberedFriend = root.dataset.rememberedFriend || '';
  const redirectTo = root.dataset.redirectTo || '/timeline';
  const porchTicket = root.dataset.porchTicket || '';
  const porchNonce = root.dataset.porchNonce || '';
  const porchDiff = Number(root.dataset.porchDiff || '13');

  const panels: Record<string, HTMLElement | null> = {
    a: document.getElementById('state-a'),
    b: document.getElementById('state-b'),
    passcode: document.getElementById('state-passcode'),
    c: document.getElementById('state-c'),
    'c-done': document.getElementById('state-c-done'),
    friend: document.getElementById('state-welcome-friend'),
  };

  let currentKey = 'a';
  let lastEnteredName = '';
  let latestKnockToken = '';
  let enteringTriggered = false;
  let prefetchStarted = false;

  const nameInput = document.getElementById('guest-name-input') as HTMLInputElement | null;
  const honeypotInput = document.getElementById('guest-website-hp') as HTMLInputElement | null;
  const authHint = document.getElementById('auth-hint');
  const passcodeInput = document.getElementById('porch-passcode-input') as HTMLInputElement | null;
  const passcodeToggleBtn = document.getElementById('btn-porch-toggle-passcode');
  const passcodeError = document.getElementById('porch-passcode-error');
  const knockDoneMsg = document.getElementById('knock-done-msg');
  const welcomeGreeting = document.getElementById('welcome-greeting');

  const ensureSilentPow = createPorchPowSolver(porchNonce, porchDiff);

  if (accessMode === 'open' && !hasActivePass) {
    void ensureSilentPow();
  }

  function syncStageHeight(targetPanel: HTMLElement | null) {
    if (!targetPanel || !stage) return;
    const h = targetPanel.offsetHeight;
    if (h > 0) {
      stage.style.height = `${h}px`;
    }
  }

  function playFirstActEntrance() {
    syncStageHeight(panels.a);
    const cardShell = document.getElementById('porch-card-shell');
    const editorialFrame = document.getElementById('porch-editorial-frame');
    const editorialImg = document.getElementById('porch-editorial-img');

    if (reduceMotion || porchEntrance === 'custom-css') {
      if (sealEl) sealEl.style.opacity = '1';
      if (titleEl) titleEl.style.opacity = '1';
      if (epigraphEl) epigraphEl.style.opacity = '1';
      if (enterWrapEl) enterWrapEl.style.opacity = '1';
      if (editorialFrame) editorialFrame.style.opacity = '1';
      scene?.setAttribute('data-am-porch-state', 'ready');
      return;
    }

    // 1) Swiss kinetic precision (zero blur, razor-clean micro-scale & slide)
    if (porchEntrance === 'swiss-slide' || porchLayout === 'minimal-blank') {
      sealEl?.animate(
        [
          { opacity: 0, transform: 'scale(0.92)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 320, delay: 40, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
      );
      titleEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 10px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 380, delay: 120, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
      );
      epigraphEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 340, delay: 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
      );
      enterWrapEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 340, delay: 320, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
      );
      setTimeout(() => scene?.setAttribute('data-am-porch-state', 'ready'), 660);
      return;
    }

    // 2) Quiet night-lamp awakening
    if (porchEntrance === 'lamp-fade' || porchLayout === 'centered-card') {
      if (porchLayout === 'centered-card') {
        cardShell?.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 16px, 0) scale(0.985)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
          ],
          { duration: 640, delay: 30, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
        );
      }
      sealEl?.animate(
        [
          { opacity: 0, transform: 'scale(0.9)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 480, delay: 120, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      titleEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 540, delay: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      epigraphEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 4px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 520, delay: 340, easing: 'ease-out', fill: 'both' }
      );
      enterWrapEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 460, delay: 460, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      setTimeout(() => scene?.setAttribute('data-am-porch-state', 'ready'), 920);
      return;
    }

    // 3) Editorial curtain unveil + horizontal right-column glide
    if (porchEntrance === 'editorial-reveal' || porchLayout === 'split-editorial') {
      editorialFrame?.animate(
        [
          { opacity: 0, clipPath: 'inset(0 0 8% 0)' },
          { opacity: 1, clipPath: 'inset(0 0 0% 0)' },
        ],
        { duration: 860, delay: 40, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      editorialImg?.animate(
        [
          { transform: 'scale(1.05)' },
          { transform: 'scale(1)' },
        ],
        { duration: 1150, delay: 40, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      sealEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(12px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 480, delay: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      titleEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(14px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 560, delay: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      epigraphEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(12px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 540, delay: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      enterWrapEl?.animate(
        [
          { opacity: 0, transform: 'translate3d(10px, 0, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 480, delay: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
      );
      setTimeout(() => scene?.setAttribute('data-am-porch-state', 'ready'), 1050);
      return;
    }

    // 4) Classic Branch (Song Ink): Signature ink-drop & BlurText four-act choreography
    sealEl?.animate(
      [
        { opacity: 0, filter: 'blur(5px)', transform: 'scale(1.09) translate3d(0, -4px, 0)' },
        { opacity: 1, filter: 'blur(0px)', transform: 'scale(1) translate3d(0, 0, 0)' },
      ],
      { duration: 540, delay: 40, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );

    titleEl?.animate(
      [
        { opacity: 0, filter: 'blur(8px)', transform: 'translate3d(0, 7px, 0)' },
        { opacity: 1, filter: 'blur(0px)', transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 620, delay: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
    );

    const epigraphDoneAt = runPorchBlurText(
      epigraphEl,
      [{ text: epigraphText }],
      reduceMotion,
      { startDelay: 420, charStep: 38, punctPause: 145 }
    );

    enterWrapEl?.animate(
      [
        { opacity: 0, filter: 'blur(6px)', transform: 'translate3d(0, 8px, 0)' },
        { opacity: 1, filter: 'blur(0px)', transform: 'translate3d(0, 0, 0)' },
      ],
      {
        duration: 520,
        delay: Math.max(980, epigraphDoneAt - 180),
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      }
    );
  }

  playFirstActEntrance();
  window.addEventListener('resize', () => syncStageHeight(panels[currentKey]));

  function showState(nextKey: string) {
    if (nextKey === currentKey) return;
    const prevPanel = panels[currentKey];
    const nextPanel = panels[nextKey];
    currentKey = nextKey;

    anchor!.classList.toggle('is-compact', nextKey !== 'a');

    if (prevPanel) {
      prevPanel.classList.remove('is-active');
      prevPanel.classList.add('is-exiting');
      prevPanel.setAttribute('aria-hidden', 'true');
      prevPanel.setAttribute('data-am-panel-state', 'leaving');
      setTimeout(() => {
        prevPanel.classList.remove('is-exiting');
        prevPanel.setAttribute('data-am-panel-state', 'idle');
      }, 360);
    }
    if (nextPanel) {
      nextPanel.setAttribute('data-am-panel-state', 'active');
    }

    Object.entries(panels).forEach(([k, el]) => {
      if (!el || k === nextKey) return;
      el.classList.remove('is-active');
      el.setAttribute('aria-hidden', 'true');
    });

    if (nextPanel) {
      nextPanel.classList.remove('is-exiting');
      nextPanel.classList.add('is-active');
      nextPanel.setAttribute('aria-hidden', 'false');
      syncStageHeight(nextPanel);

      if (!reduceMotion) {
        nextPanel.querySelectorAll<HTMLElement>('[data-panel-stagger]').forEach((child) => {
          const order = Number(child.dataset.panelStagger || 0);
          child.animate(
            [
              { opacity: 0, filter: 'blur(6px)', transform: 'translate3d(0, 8px, 0)' },
              { opacity: 1, filter: 'blur(0px)', transform: 'translate3d(0, 0, 0)' },
            ],
            {
              duration: 460,
              delay: 85 + order * 85,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'both',
            }
          );
        });
      }
    }
  }

  function warmUpSanctuaryTarget() {
    if (prefetchStarted) return;
    prefetchStarted = true;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = redirectTo;
    document.head.appendChild(link);
  }

  function pushDoorWithSegments(segments: BlurSegment[]) {
    if (enteringTriggered) return;
    enteringTriggered = true;

    warmUpSanctuaryTarget();
    showState('friend');

    const greetingDoneAt = runPorchBlurText(welcomeGreeting, segments, reduceMotion, {
      startDelay: 120,
      charStep: 38,
      punctPause: 135,
    });
    syncStageHeight(panels.friend);

    let doorOpened = false;
    const executeDoorTransition = () => {
      if (doorOpened) return;
      doorOpened = true;

      try {
        sessionStorage.setItem('mrsong_porch_enter', String(Date.now()));
      } catch (_err) {
        // Ignore Safari private mode quota error
      }

      const supportsCrossDocVT =
        !reduceMotion &&
        'onpagereveal' in window &&
        typeof CSS !== 'undefined' &&
        CSS.supports('view-transition-name', 'root');

      if (supportsCrossDocVT) {
        window.location.href = redirectTo;
        return;
      }

      scene!.classList.add('is-entering-door');
      setTimeout(
        () => {
          window.location.href = redirectTo;
        },
        reduceMotion ? 60 : 540
      );
    };

    const waitMs = reduceMotion ? 650 : Math.max(1350, Math.round(greetingDoneAt + 880));
    const timer = setTimeout(executeDoorTransition, waitMs);

    const skipHandler = () => {
      clearTimeout(timer);
      executeDoorTransition();
    };
    setTimeout(() => {
      root!.addEventListener('click', skipHandler, { once: true });
      window.addEventListener(
        'keydown',
        (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') skipHandler();
        },
        { once: true }
      );
    }, 180);
  }

  const pushDoorNamedFriend = (friendDisplay: string) => {
    const parts = welcomeTemplate.split('{name}');
    if (parts.length >= 2) {
      const segs: BlurSegment[] = [];
      parts.forEach((p, idx) => {
        if (p) segs.push({ text: p });
        if (idx < parts.length - 1) {
          segs.push({ text: friendDisplay, className: 'font-medium text-primary' });
        }
      });
      pushDoorWithSegments(segs);
    } else {
      pushDoorWithSegments([{ text: welcomeTemplate }]);
    }
  };
  const pushDoorPasscodeGuest = () =>
    pushDoorWithSegments([{ text: '暗号已合，欢迎进入。' }]);
  const pushDoorOpenGuest = () =>
    pushDoorWithSegments([{ text: '欢迎进入。' }]);

  /* ==================== 门廊按钮与三模式鉴权交互 ==================== */
  const enterBtn = document.getElementById('btn-enter') as HTMLButtonElement | null;
  enterBtn?.addEventListener('click', async () => {
    if (hasActivePass) {
      if (rememberedFriend) pushDoorNamedFriend(rememberedFriend);
      else if (accessMode === 'passcode') pushDoorPasscodeGuest();
      else pushDoorOpenGuest();
      return;
    }

    if (accessMode === 'passcode') {
      showState('passcode');
      setTimeout(() => passcodeInput?.focus(), 240);
      return;
    }

    if (accessMode === 'open') {
      enterBtn.disabled = true;
      try {
        const pow = await ensureSilentPow();
        const res = await fetch('/api/porch/open-pass', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticket: porchTicket,
            pow,
            webdriver: navigator.webdriver === true,
            website: honeypotInput?.value || '',
          }),
        });
        if (res.ok) pushDoorOpenGuest();
        else window.location.href = redirectTo;
      } catch (_err) {
        window.location.href = redirectTo;
      } finally {
        enterBtn.disabled = false;
      }
      return;
    }

    void ensureSilentPow();
    showState('b');
    setTimeout(() => nameInput?.focus(), 260);
  });

  /* 通行暗号模式交互 */
  passcodeToggleBtn?.addEventListener('click', () => {
    if (!passcodeInput) return;
    const isPwd = passcodeInput.type === 'password';
    passcodeInput.type = isPwd ? 'text' : 'password';
    const icon = passcodeToggleBtn.querySelector('span');
    if (icon) icon.textContent = isPwd ? 'visibility_off' : 'visibility';
  });

  passcodeInput?.addEventListener('input', () => {
    if (passcodeError && !passcodeError.hidden) {
      passcodeError.hidden = true;
      syncStageHeight(panels.passcode);
    }
  });

  document.getElementById('passcode-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = (passcodeInput?.value || '').trim();
    if (!raw) {
      if (passcodeError) {
        passcodeError.textContent = '请输入通行暗号';
        passcodeError.hidden = false;
        syncStageHeight(panels.passcode);
      }
      passcodeInput?.focus();
      return;
    }

    const submitBtn = document.getElementById('btn-passcode-submit') as HTMLButtonElement | null;
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await fetch('/api/porch/passcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: raw, website: honeypotInput?.value || '' }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (passcodeError) {
          passcodeError.textContent = data.error || '请稍候再试';
          passcodeError.hidden = false;
          syncStageHeight(panels.passcode);
        }
        return;
      }
      if (data.matched) {
        if (passcodeError) passcodeError.hidden = true;
        pushDoorPasscodeGuest();
      } else if (passcodeError) {
        passcodeError.textContent = data.error || '暗号未对上，请核对最新暗号后再试';
        passcodeError.hidden = false;
        syncStageHeight(panels.passcode);
      }
    } catch (_err) {
      if (passcodeError) {
        passcodeError.textContent = '网络微恙，请稍后再试';
        passcodeError.hidden = false;
        syncStageHeight(panels.passcode);
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  /* 故人白名单模式交互 */
  document.getElementById('btn-back-edit-name')?.addEventListener('click', () => {
    showState('b');
    setTimeout(() => {
      nameInput?.focus();
      nameInput?.select();
    }, 240);
  });

  nameInput?.addEventListener('input', () => {
    if (authHint) {
      authHint.hidden = true;
      syncStageHeight(panels.b);
    }
  });

  document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = (nameInput?.value || '').trim();
    if (!raw) {
      if (authHint) {
        authHint.textContent = '请输入您的名字';
        authHint.hidden = false;
        syncStageHeight(panels.b);
      }
      nameInput?.focus();
      return;
    }

    lastEnteredName = raw;
    const submitBtn = document.getElementById('btn-verify-submit') as HTMLButtonElement | null;
    if (submitBtn) submitBtn.disabled = true;

    try {
      void ensureSilentPow();
      const res = await fetch('/api/porch/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: raw,
          ticket: porchTicket,
          website: honeypotInput?.value || '',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (authHint) {
          authHint.textContent = data.error || '稍候再试';
          authHint.hidden = false;
          syncStageHeight(panels.b);
        }
        return;
      }
      if (data.matched) pushDoorNamedFriend(data.friendName || raw);
      else {
        latestKnockToken = data.knockToken || '';
        showState('c');
      }
    } catch (_err) {
      if (authHint) {
        authHint.textContent = '网络微恙，请稍后再试';
        authHint.hidden = false;
        syncStageHeight(panels.b);
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  document.getElementById('btn-knock')?.addEventListener('click', async () => {
    const knockBtn = document.getElementById('btn-knock') as HTMLButtonElement | null;
    if (knockBtn) knockBtn.disabled = true;
    try {
      const pow = await ensureSilentPow();
      const res = await fetch('/api/porch/knock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: lastEnteredName,
          knockToken: latestKnockToken,
          pow,
          website: honeypotInput?.value || '',
        }),
      });
      const data = await res.json().catch(() => ({ ok: true }));
      const finalMsg =
        !res.ok && data.error ? String(data.error) : '申请已提交，等待审核通过。';
      showState('c-done');
      runPorchBlurText(knockDoneMsg, [{ text: finalMsg }], reduceMotion, {
        startDelay: 110,
        charStep: 38,
        punctPause: 135,
      });
      syncStageHeight(panels['c-done']);
    } finally {
      if (knockBtn) knockBtn.disabled = false;
    }
  });

  initPorchMagnets(reduceMotion);
}
