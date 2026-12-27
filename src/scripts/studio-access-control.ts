import type { AccessControlAdminView, AccessMode, BannedIpEntry, GuestsData } from '../lib/storage/types';

interface StudioAccessPayload extends GuestsData {
  accessControl?: AccessControlAdminView;
}

function al(zhCn: string, zhTw: string, en: string): string {
  const loc = typeof window !== 'undefined' ? (window as any).__ANYMLOG_LOCALE__ : 'zh-CN';
  if (loc === 'en') return en;
  if (loc === 'zh-TW') return zhTw;
  return zhCn;
}

function formatIsoMinute(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function initStudioAccessControl(): void {
  const sectionEl = document.getElementById('view-guests');
  if (!sectionEl) return;

  const modeCards = Array.from(sectionEl.querySelectorAll<HTMLButtonElement>('.access-mode-card'));
  const panelWhitelist = document.getElementById('panel-whitelist-config');
  const panelPasscode = document.getElementById('panel-passcode-config');
  const panelAnticrawl = document.getElementById('panel-anticrawl-config');

  const passcodeInput = document.getElementById('studio-passcode-input') as HTMLInputElement | null;
  const passcodeEyeBtn = document.getElementById('btn-toggle-passcode-eye');
  const copyPasscodeBtn = document.getElementById('btn-copy-passcode');
  const updatePasscodeBtn = document.getElementById('btn-update-passcode') as HTMLButtonElement | null;
  const passcodeMetaLabel = document.getElementById('passcode-meta-label');
  const passcodeFeedback = document.getElementById('passcode-action-feedback');
  const allowIndexingChk = document.getElementById('chk-open-allow-indexing') as HTMLInputElement | null;
  const directTimelineChk = document.getElementById('chk-open-direct-timeline') as HTMLInputElement | null;

  const pendingListEl = document.getElementById('pending-list');
  const whitelistListEl = document.getElementById('whitelist-list');
  const btnIgnoreAllEl = document.getElementById('btn-ignore-all') as HTMLButtonElement | null;
  const bannedDrawerEl = document.getElementById('banned-ips-drawer');
  const bannedIpsListEl = document.getElementById('banned-ips-list');
  const whitelistFilterInput = document.getElementById('whitelist-filter-input') as HTMLInputElement | null;

  let currentMode = (sectionEl.dataset.activeAccessMode || 'whitelist') as AccessMode;
  let bannedDrawerOpen = false;
  let feedbackTimer = 0;

  function showPasscodeFeedback(msg: string, isError = false) {
    if (!passcodeFeedback) return;
    passcodeFeedback.textContent = msg;
    passcodeFeedback.classList.toggle('text-accent', isError);
    passcodeFeedback.classList.toggle('text-primary', !isError);
    if (feedbackTimer) window.clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => {
      if (passcodeFeedback) passcodeFeedback.textContent = '';
    }, 3200);
  }

  function applyActiveModeUi(mode: AccessMode) {
    currentMode = mode;
    sectionEl!.dataset.activeAccessMode = mode;

    modeCards.forEach((card) => {
      const cardMode = card.dataset.accessMode as AccessMode;
      const isSelected = cardMode === mode;
      card.setAttribute('aria-checked', String(isSelected));
      card.classList.toggle('border-primary', isSelected);
      card.classList.toggle('bg-secondary-container/35', isSelected);
      card.classList.toggle('md:bg-surface-container-lowest', isSelected);
      card.classList.toggle('border-outline-variant', !isSelected);
      card.classList.toggle('bg-surface-container-lowest', !isSelected);
      card.classList.toggle('md:bg-surface-container-low', !isSelected);
      card.classList.toggle('hover:border-primary/60', !isSelected);

      const badge = card.querySelector<HTMLElement>('.mode-active-badge');
      if (badge) {
        badge.classList.toggle('inline-flex', isSelected);
        badge.classList.toggle('hidden', !isSelected);
      }
    });

    // Strictly display ONLY the configuration panel for the selected mode
    if (panelWhitelist) panelWhitelist.hidden = mode !== 'whitelist';
    if (panelPasscode) panelPasscode.hidden = mode !== 'passcode';
    if (panelAnticrawl) panelAnticrawl.hidden = mode !== 'open';

    // Sidebar pending knock badge only calls attention when whitelist mode is active
    const sidebarBadge = document.getElementById('sidebar-pending-badge');
    if (sidebarBadge) {
      const count = Number(sidebarBadge.textContent || '0');
      sidebarBadge.hidden = mode !== 'whitelist' || count <= 0;
    }
  }

  function syncBannedToggles(count: number) {
    const toggles = sectionEl!.querySelectorAll<HTMLButtonElement>('.btn-toggle-shared-banned');
    if (count === 0) {
      bannedDrawerOpen = false;
      if (bannedDrawerEl) bannedDrawerEl.hidden = true;
    }
    toggles.forEach((btn) => {
      btn.hidden = count === 0;
      btn.setAttribute('aria-expanded', String(bannedDrawerOpen));
      const isOpenPanelBtn = btn.closest('#panel-anticrawl-config') !== null;
      const arrow = bannedDrawerOpen ? '▴' : '▾';
      btn.textContent = isOpenPanelBtn
        ? al(`已自动/手动封禁 ${count} 个 IP ${arrow}`, `已自動/手動封鎖 ${count} 個 IP ${arrow}`, `${count} banned IPs ${arrow}`)
        : al(`已封禁 ${count} 个 IP ${arrow}`, `已封鎖 ${count} 個 IP ${arrow}`, `${count} banned IPs ${arrow}`);
    });
  }

  function refreshAllAccessDom(data: StudioAccessPayload) {
    if (data.accessControl) {
      applyActiveModeUi(data.accessControl.mode);
      if (passcodeMetaLabel) {
        const ts = formatIsoMinute(data.accessControl.passcodeUpdatedAt);
        passcodeMetaLabel.textContent = al(
          `版本 v${data.accessControl.passcodeVersion} · 更新于 ${ts}`,
          `版本 v${data.accessControl.passcodeVersion} · 更新於 ${ts}`,
          `v${data.accessControl.passcodeVersion} · Updated ${ts}`
        );
      }
      if (passcodeInput && document.activeElement !== passcodeInput) {
        passcodeInput.value = data.accessControl.passcode;
      }
      if (allowIndexingChk) {
        allowIndexingChk.checked = Boolean(data.accessControl.allowSearchIndexing);
      }
      if (directTimelineChk && data.accessControl) {
        directTimelineChk.checked = Boolean(data.accessControl.openDirectToTimeline);
      }
    }

    const pCount = (data.pendingKnocks || []).length;
    const wCount = (data.whitelist || []).length;
    const bannedList: BannedIpEntry[] = Array.isArray(data.bannedIps) ? data.bannedIps : [];

    const pLabel = document.getElementById('pending-count-label');
    const wLabel = document.getElementById('whitelist-count-label');
    const cardPill = document.getElementById('card-whitelist-count-pill');
    const badge = document.getElementById('sidebar-pending-badge');
    const dashP = document.getElementById('dash-pending-count');
    const dashW = document.getElementById('dash-whitelist-count');

    if (pLabel) pLabel.textContent = al(`${pCount} 条待审`, `${pCount} 筆待審`, `${pCount} pending`);
    if (wLabel) wLabel.textContent = al(`${wCount} 位访客`, `${wCount} 位訪客`, `${wCount} guests`);
    if (cardPill) cardPill.textContent = al(`${wCount} 位 · 需审批`, `${wCount} 位 · 需審核`, `${wCount} allowed`);
    sectionEl!.querySelectorAll<HTMLElement>('.preserved-whitelist-count').forEach((el) => {
      el.textContent = String(wCount);
    });
    if (btnIgnoreAllEl) btnIgnoreAllEl.hidden = pCount === 0;
    if (badge) {
      badge.textContent = String(pCount);
      badge.hidden = currentMode !== 'whitelist' || pCount === 0;
    }
    const unitHtml = al(
      ' <span class="font-body text-body-sm text-on-surface-variant">位</span>',
      ' <span class="font-body text-body-sm text-on-surface-variant">位</span>',
      ''
    );
    if (dashP) {
      dashP.innerHTML = `${pCount}${unitHtml}`;
    }
    if (dashW) {
      dashW.innerHTML = `${wCount}${unitHtml}`;
    }

    if (pendingListEl) {
      pendingListEl.replaceChildren();
      if (pCount === 0) {
        const emptyLi = document.createElement('li');
        emptyLi.className = 'py-gutter-md font-body text-body-sm text-on-surface-variant';
        emptyLi.textContent = al('暂无待审核的访客申请。', '暫無待審核的訪客申請。', 'No pending access requests.');
        pendingListEl.appendChild(emptyLi);
      } else {
        data.pendingKnocks.forEach((knk) => {
          const li = document.createElement('li');
          li.className = 'py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md';
          li.dataset.knockId = knk.id;
          li.dataset.knockIp = knk.ip || '';

          const count = Number(knk.count || 1);
          const countBadgeHtml =
            count > 1
              ? `<span class="knock-count-badge px-1.5 py-0.5 rounded-sm bg-surface-container border border-outline-variant font-body text-label-md text-on-surface-variant tabular-nums">${al(`叩门 ${count} 次`, `叩門 ${count} 次`, `${count} requests`)}</span>`
              : '';
          const banBtnHtml = knk.ip
            ? `<button type="button" class="btn-ban-ip px-gutter-xs py-gutter-xs font-body text-label-md text-on-surface-variant hover:text-accent transition-colors">${al('封禁 IP', '封鎖 IP', 'Ban IP')}</button>`
            : '';

          li.innerHTML = `
            <div class="flex flex-col gap-gutter-xs">
              <div class="flex items-center gap-gutter-sm">
                <span class="guest-name font-body font-medium text-title-md text-on-surface"></span>
                ${countBadgeHtml}
              </div>
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-mono-sm text-on-surface-variant tabular-nums">
                <span class="knock-time"></span>
                <span aria-hidden="true">·</span>
                <span class="knock-region font-body"></span>
                <span aria-hidden="true">·</span>
                <span class="knock-ip"></span>
              </div>
            </div>
            <div class="flex items-center gap-gutter-sm shrink-0">
              ${banBtnHtml}
              <button type="button" class="btn-ignore-knock px-gutter-sm py-gutter-xs rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:text-on-surface transition-colors">${al('忽略', '忽略', 'Ignore')}</button>
              <button type="button" class="btn-approve-knock px-gutter-md py-gutter-xs rounded bg-primary text-on-primary font-body text-label-md hover:bg-primary-container transition-colors">${al('放行', '放行', 'Approve')}</button>
            </div>
          `;
          const nameSpan = li.querySelector('.guest-name');
          const timeSpan = li.querySelector('.knock-time');
          const regionSpan = li.querySelector('.knock-region');
          const ipSpan = li.querySelector('.knock-ip');
          if (nameSpan) nameSpan.textContent = knk.name;
          if (timeSpan) timeSpan.textContent = al(`${formatIsoMinute(knk.knockedAt)} 叩门`, `${formatIsoMinute(knk.knockedAt)} 叩門`, `Requested ${formatIsoMinute(knk.knockedAt)}`);
          if (regionSpan) regionSpan.textContent = knk.region || '未知地域';
          if (ipSpan) ipSpan.textContent = knk.ip || '未记录 IP';
          pendingListEl.appendChild(li);
        });
      }
    }

    syncBannedToggles(bannedList.length);
    if (bannedIpsListEl) {
      bannedIpsListEl.replaceChildren();
      bannedList.forEach((b) => {
        const li = document.createElement('li');
        li.className = 'py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm';
        li.dataset.bannedIp = b.ip;
        li.innerHTML = `
          <div class="banned-meta flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-mono-sm text-on-surface-variant tabular-nums">
            <span class="b-ip text-on-surface"></span>
          </div>
          <button type="button" class="btn-unban-ip font-body text-label-md text-primary hover:underline underline-offset-4 shrink-0">解除封禁</button>
        `;
        const metaDiv = li.querySelector('.banned-meta');
        const ipSpan = li.querySelector('.b-ip');
        if (ipSpan) ipSpan.textContent = b.ip;
        if (metaDiv && b.region) {
          const dot = document.createElement('span');
          dot.textContent = '·';
          const reg = document.createElement('span');
          reg.className = 'font-body';
          reg.textContent = b.region;
          metaDiv.append(dot, reg);
        }
        const reason = b.triggerReason || (b.reasonName ? `曾填「${b.reasonName}」` : '');
        if (metaDiv && reason) {
          const dot = document.createElement('span');
          dot.textContent = '·';
          const rsn = document.createElement('span');
          rsn.className = 'font-body text-label-md';
          rsn.textContent = reason;
          metaDiv.append(dot, rsn);
        }
        bannedIpsListEl.appendChild(li);
      });
    }

    if (whitelistListEl) {
      whitelistListEl.replaceChildren();
      (data.whitelist || []).forEach((g) => {
        const li = document.createElement('li');
        li.className = 'whitelist-row py-gutter-sm flex items-center justify-between gap-gutter-md';
        li.dataset.guestName = g.name;
        li.innerHTML = `
          <div class="flex items-center gap-gutter-md">
            <span class="g-name font-body font-medium text-body-md text-on-surface"></span>
            <span class="font-mono text-mono-sm text-on-surface-variant">${(g.addedAt || '').slice(0, 10)} 加入</span>
          </div>
          <button type="button" class="btn-remove-guest px-gutter-sm py-gutter-xs rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:text-accent hover:border-accent">移除</button>
        `;
        const nameSpan = li.querySelector('.g-name');
        if (nameSpan) nameSpan.textContent = g.name;
        whitelistListEl.appendChild(li);
      });
    }
  }

  async function postStudioAccess(payload: Record<string, unknown>) {
    const res = await fetch('/api/studio/guests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    return { res, data };
  }

  /* 1. 三种互斥模式单选切换 */
  modeCards.forEach((card) => {
    card.addEventListener('click', async () => {
      const targetMode = card.dataset.accessMode as AccessMode | undefined;
      if (!targetMode || targetMode === currentMode) return;
      // Optimistically switch panel immediately for crisp responsiveness, then persist
      const prevMode = currentMode;
      applyActiveModeUi(targetMode);
      try {
        const { res, data } = await postStudioAccess({
          action: 'set_access_mode',
          mode: targetMode,
        });
        if (res.ok && data.ok) {
          refreshAllAccessDom(data);
        } else {
          applyActiveModeUi(prevMode);
        }
      } catch (_err) {
        applyActiveModeUi(prevMode);
      }
    });
  });

  /* 2. 通行暗号：小眼睛显隐、一键复制与更新保存 */
  passcodeEyeBtn?.addEventListener('click', () => {
    if (!passcodeInput) return;
    const isText = passcodeInput.type === 'text';
    passcodeInput.type = isText ? 'password' : 'text';
    const icon = passcodeEyeBtn.querySelector('span');
    if (icon) icon.textContent = isText ? 'visibility_off' : 'visibility';
  });

  copyPasscodeBtn?.addEventListener('click', async () => {
    const val = (passcodeInput?.value || '').trim();
    if (!val) {
      showPasscodeFeedback('请先输入暗号内容', true);
      return;
    }
    try {
      await navigator.clipboard.writeText(val);
      showPasscodeFeedback('暗号已复制，可直接发送至社群');
    } catch (_err) {
      passcodeInput?.select();
      document.execCommand('copy');
      showPasscodeFeedback('暗号已复制');
    }
  });

  updatePasscodeBtn?.addEventListener('click', async () => {
    const val = (passcodeInput?.value || '').trim();
    if (val.length < 2) {
      showPasscodeFeedback('暗号至少需要 2 个字符', true);
      passcodeInput?.focus();
      return;
    }
    updatePasscodeBtn.disabled = true;
    try {
      const { res, data } = await postStudioAccess({
        action: 'update_passcode',
        passcode: val,
      });
      if (res.ok && data.ok) {
        if (passcodeInput) passcodeInput.value = val;
        refreshAllAccessDom(data);
        showPasscodeFeedback('新暗号已生效，旧会话已即时吊销');
      } else {
        showPasscodeFeedback(data.error || '更新失败', true);
      }
    } catch (_err) {
      showPasscodeFeedback('网络微恙，更新未成功', true);
    } finally {
      updatePasscodeBtn.disabled = false;
    }
  });

  passcodeInput?.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      updatePasscodeBtn?.click();
    }
  });

  /* 3. 封禁 IP 抽屉折叠与解除封禁 */
  sectionEl.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>(
      '.btn-toggle-shared-banned'
    );
    if (!btn || !bannedDrawerEl) return;
    bannedDrawerOpen = !bannedDrawerOpen;
    bannedDrawerEl.hidden = !bannedDrawerOpen;
    const count = bannedIpsListEl?.children.length || 0;
    syncBannedToggles(count);
  });

  bannedIpsListEl?.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('btn-unban-ip')) return;
    const li = target.closest('li') as HTMLElement | null;
    const ip = li?.dataset.bannedIp;
    if (!ip) return;
    const { res, data } = await postStudioAccess({ action: 'unban_ip', ip });
    if (res.ok && data.ok) refreshAllAccessDom(data);
  });

  /* 4. 白名单模式：待应门审批与老友白名单增删查 */
  btnIgnoreAllEl?.addEventListener('click', async () => {
    const { res, data } = await postStudioAccess({ action: 'ignore_all' });
    if (res.ok && data.ok) refreshAllAccessDom(data);
  });

  pendingListEl?.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const li = target.closest('li') as HTMLElement | null;
    if (!li) return;
    const id = li.dataset.knockId;
    const ip = li.dataset.knockIp;
    if (target.classList.contains('btn-approve-knock')) {
      const { res, data } = await postStudioAccess({ action: 'approve', id });
      if (res.ok && data.ok) refreshAllAccessDom(data);
    } else if (target.classList.contains('btn-ignore-knock')) {
      const { res, data } = await postStudioAccess({ action: 'ignore', id });
      if (res.ok && data.ok) refreshAllAccessDom(data);
    } else if (target.classList.contains('btn-ban-ip')) {
      const { res, data } = await postStudioAccess({ action: 'ban_ip', id, ip });
      if (res.ok && data.ok) refreshAllAccessDom(data);
    }
  });

  whitelistListEl?.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('btn-remove-guest')) return;
    const li = target.closest('li') as HTMLElement | null;
    const name = li?.dataset.guestName;
    if (!name) return;
    const { res, data } = await postStudioAccess({ action: 'remove', name });
    if (res.ok && data.ok) refreshAllAccessDom(data);
  });

  document.getElementById('manual-add-guest-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('manual-guest-name') as HTMLInputElement | null;
    const name = (input?.value || '').trim();
    if (!name) return;
    const { res, data } = await postStudioAccess({ action: 'add', name });
    if (res.ok && data.ok) {
      if (input) input.value = '';
      refreshAllAccessDom(data);
    }
  });

  allowIndexingChk?.addEventListener('change', async () => {
    allowIndexingChk.disabled = true;
    try {
      const { res, data } = await postStudioAccess({
        action: 'set_search_indexing',
        enabled: allowIndexingChk.checked,
      });
      if (res.ok && data.ok) refreshAllAccessDom(data);
    } finally {
      allowIndexingChk.disabled = false;
    }
  });

  directTimelineChk?.addEventListener('change', async () => {
    directTimelineChk.disabled = true;
    try {
      const { res, data } = await postStudioAccess({
        action: 'set_open_direct_timeline',
        enabled: directTimelineChk.checked,
      });
      if (res.ok && data.ok) refreshAllAccessDom(data);
    } finally {
      directTimelineChk.disabled = false;
    }
  });

  whitelistFilterInput?.addEventListener('input', () => {
    const q = whitelistFilterInput.value.trim().toLowerCase();
    sectionEl.querySelectorAll<HTMLElement>('.whitelist-row').forEach((row) => {
      const name = (row.dataset.guestName || '').toLowerCase();
      row.hidden = Boolean(q && !name.includes(q));
    });
  });
}
