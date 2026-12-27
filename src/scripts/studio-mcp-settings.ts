interface McpTokenView {
  id: string;
  clientName: string;
  tokenPrefix: string;
  plainToken: string;
  createdAt: string;
  lastUsedAt?: string | null;
}

interface McpAdminState {
  enabled: boolean;
  tokens: McpTokenView[];
}

function cl(zhCn: string, zhTw: string, en: string): string {
  const loc = (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ || 'zh-CN';
  return loc === 'en' ? en : loc === 'zh-TW' ? zhTw : zhCn;
}

export function initStudioMcpSettings(opts: {
  mcpEndpointUrl: string;
  initialState: McpAdminState;
}): void {
  let mcpState: McpAdminState = opts.initialState || { enabled: false, tokens: [] };
  const mcpEndpointUrl = opts.mcpEndpointUrl.replace(/\/+$/, '');

  const mcpToggleBtn = document.getElementById('btn-mcp-toggle');
  const mcpTokenListEl = document.getElementById('mcp-token-list');
  const mcpClientTabsEl = document.getElementById('mcp-client-tabs');
  const mcpJsonEl = document.getElementById('mcp-json-code');
  const onetimeBanner = document.getElementById('mcp-onetime-banner');
  const onetimeSecret = document.getElementById('mcp-onetime-secret');

  const modeDesktopBtn = document.getElementById('btn-mcp-mode-desktop');
  const modeWebBtn = document.getElementById('btn-mcp-mode-web');
  const panelDesktop = document.getElementById('mcp-panel-desktop');
  const panelWeb = document.getElementById('mcp-panel-web');
  const webDirectUrlEl = document.getElementById('mcp-web-direct-url');
  const webBaseUrlEl = document.getElementById('mcp-web-oauth-url');
  const webClientIdEl = document.getElementById('mcp-web-client-id');
  const webClientSecretEl = document.getElementById('mcp-web-client-secret');

  let selectedMcpTokenId = mcpState.tokens?.[0]?.id || '';
  let activeGuideMode: 'desktop' | 'web' = 'desktop';

  function flashCopyButton(btn: HTMLElement | null, doneLabel = '已复制') {
    if (!btn) return;
    const prev = btn.dataset.origLabel || btn.textContent || '复制';
    btn.dataset.origLabel = prev;
    btn.textContent = doneLabel;
    setTimeout(() => {
      btn.textContent = prev;
    }, 1400);
  }

  function updateGuideModeUi() {
    const activeCls =
      'px-gutter-md py-1 rounded bg-primary text-on-primary font-body text-label-md transition-colors';
    const idleCls =
      'px-gutter-md py-1 rounded bg-surface border border-outline-variant text-on-surface-variant hover:border-primary font-body text-label-md transition-colors';
    if (modeDesktopBtn) modeDesktopBtn.className = activeGuideMode === 'desktop' ? activeCls : idleCls;
    if (modeWebBtn) modeWebBtn.className = activeGuideMode === 'web' ? activeCls : idleCls;
    if (panelDesktop) panelDesktop.hidden = activeGuideMode !== 'desktop';
    if (panelWeb) panelWeb.hidden = activeGuideMode !== 'web';
  }

  function renderMcpSection() {
    if (!mcpTokenListEl || !mcpClientTabsEl || !mcpJsonEl) return;
    const tokens = mcpState.tokens || [];
    if (!tokens.some((t) => t.id === selectedMcpTokenId)) {
      selectedMcpTokenId = tokens[0]?.id || '';
    }

    mcpTokenListEl.replaceChildren();
    if (tokens.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'py-gutter-sm font-body text-body-sm text-on-surface-variant';
      emptyLi.textContent = cl(
        '当前尚未签发访问令牌，请在右上角输入客户端名称（如 Gemini 或 Antigravity）新建一枚。',
        '目前尚未簽發存取權杖，請在右上角輸入用戶端名稱（如 Gemini 或 Antigravity）新增一枚。',
        'No access tokens issued yet. Enter a client name above to create one.'
      );
      mcpTokenListEl.appendChild(emptyLi);
    }

    tokens.forEach((t) => {
      const li = document.createElement('li');
      li.className =
        'py-gutter-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 lg:gap-gutter-md';

      const nameEl = document.createElement('span');
      nameEl.className = 'client-name font-body font-medium text-body-md text-on-surface truncate';
      nameEl.textContent = t.clientName;

      const prefixEl = document.createElement('code');
      prefixEl.className =
        'font-mono text-mono-sm text-on-surface-variant px-1.5 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/60 w-fit max-w-full overflow-x-auto';
      prefixEl.textContent = t.tokenPrefix;

      const revokeBtn = document.createElement('button');
      revokeBtn.type = 'button';
      revokeBtn.className =
        'btn-revoke px-gutter-sm py-1 rounded border border-outline-variant bg-surface font-body text-label-md text-on-surface-variant hover:text-accent hover:border-accent shrink-0';
      revokeBtn.textContent = cl('吊销', '撤銷', 'Revoke');
      revokeBtn.addEventListener('click', async () => {
        if (!confirm(cl(`确定吊销「${t.clientName}」的 MCP 访问令牌吗？`, `確定撤銷「${t.clientName}」的 MCP 存取權杖嗎？`, `Revoke MCP token for "${t.clientName}"?`))) return;
        const res = await fetch('/api/studio/mcp-tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'revoke', tokenId: t.id }),
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          mcpState = data;
          renderMcpSection();
        }
      });

      const topRow = document.createElement('div');
      topRow.className = 'flex items-center justify-between gap-gutter-sm lg:contents';
      topRow.append(nameEl, revokeBtn);

      const leftGroup = document.createElement('div');
      leftGroup.className = 'hidden lg:flex items-center gap-gutter-md min-w-0';
      const desktopName = nameEl.cloneNode(true);
      const desktopPrefix = prefixEl.cloneNode(true);
      leftGroup.append(desktopName, desktopPrefix);

      const mobileWrap = document.createElement('div');
      mobileWrap.className = 'flex flex-col gap-1.5 lg:hidden';
      const mobileTop = document.createElement('div');
      mobileTop.className = 'flex items-center justify-between gap-gutter-sm';
      const mobileRevoke = revokeBtn.cloneNode(true) as HTMLButtonElement;
      mobileRevoke.addEventListener('click', () => revokeBtn.click());
      mobileTop.append(nameEl, mobileRevoke);
      mobileWrap.append(mobileTop, prefixEl);

      const desktopRevokeWrap = document.createElement('div');
      desktopRevokeWrap.className = 'hidden lg:block shrink-0';
      desktopRevokeWrap.append(revokeBtn);

      li.append(mobileWrap, leftGroup, desktopRevokeWrap);
      mcpTokenListEl.appendChild(li);
    });

    mcpClientTabsEl.replaceChildren();
    tokens.forEach((t) => {
      const active = t.id === selectedMcpTokenId;
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `px-gutter-md py-gutter-xs rounded-full font-body text-label-md transition-colors ${
        active
          ? 'bg-primary text-on-primary'
          : 'bg-surface border border-outline-variant text-on-surface-variant hover:border-primary'
      }`;
      tab.textContent = t.clientName;
      tab.addEventListener('click', () => {
        selectedMcpTokenId = t.id;
        renderMcpSection();
      });
      mcpClientTabsEl.appendChild(tab);
    });

    const currentTok = tokens.find((t) => t.id === selectedMcpTokenId);
    const tokenValue = currentTok?.plainToken || '<请先新建一枚访问令牌>';
    const clientSlug =
      (currentTok?.clientName || 'gemini')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 24) || 'gemini';

    mcpJsonEl.textContent = JSON.stringify(
      {
        mcpServers: {
          'mr-song-studio': {
            url: mcpEndpointUrl,
            headers: {
              Authorization: `Bearer ${tokenValue}`,
            },
          },
        },
      },
      null,
      2
    );

    const directUrl = currentTok?.plainToken
      ? `${mcpEndpointUrl}/${currentTok.plainToken}`
      : `${mcpEndpointUrl}/<请先新建访问令牌>`;

    if (webDirectUrlEl) webDirectUrlEl.textContent = directUrl;
    if (webBaseUrlEl) webBaseUrlEl.textContent = mcpEndpointUrl;
    if (webClientIdEl) webClientIdEl.textContent = clientSlug;
    if (webClientSecretEl) webClientSecretEl.textContent = tokenValue;
    updateGuideModeUi();
  }

  modeDesktopBtn?.addEventListener('click', () => {
    activeGuideMode = 'desktop';
    updateGuideModeUi();
  });

  modeWebBtn?.addEventListener('click', () => {
    activeGuideMode = 'web';
    updateGuideModeUi();
  });

  mcpToggleBtn?.addEventListener('click', async () => {
    const current = mcpToggleBtn.getAttribute('aria-checked') === 'true';
    const res = await fetch('/api/studio/mcp-tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle', enabled: !current }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      const on = Boolean(data.enabled);
      mcpState.enabled = on;
      mcpToggleBtn.setAttribute('aria-checked', String(on));
      mcpToggleBtn.className = `inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-full font-body text-label-md transition-colors ${
        on
          ? 'bg-primary text-on-primary'
          : 'bg-surface border border-outline-variant text-on-surface-variant'
      }`;
      const span = mcpToggleBtn.querySelector('span');
      if (span) span.textContent = on ? 'MCP 服务已启用' : 'MCP 服务已暂停';
    }
  });

  document.getElementById('mcp-new-token-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameInput = document.getElementById('mcp-new-client-name') as HTMLInputElement | null;
    const clientName = (nameInput?.value || '').trim() || 'CustomAgent';
    const res = await fetch('/api/studio/mcp-tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', clientName }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      if (nameInput) nameInput.value = '';
      mcpState = data;
      selectedMcpTokenId = data.created.id;
      if (onetimeBanner && onetimeSecret) {
        onetimeSecret.textContent = data.created.token;
        onetimeBanner.hidden = false;
      }
      renderMcpSection();
    }
  });

  document.getElementById('btn-copy-onetime-token')?.addEventListener('click', (e) => {
    const txt = onetimeSecret?.textContent || '';
    if (txt) {
      navigator.clipboard?.writeText(txt);
      flashCopyButton(e.currentTarget as HTMLElement);
    }
  });

  document.getElementById('btn-copy-mcp-url')?.addEventListener('click', (e) => {
    navigator.clipboard?.writeText(mcpEndpointUrl);
    flashCopyButton(e.currentTarget as HTMLElement);
  });

  document.getElementById('btn-copy-mcp-json')?.addEventListener('click', () => {
    const txt = mcpJsonEl?.textContent || '';
    navigator.clipboard?.writeText(txt);
    const fb = document.getElementById('mcp-copy-feedback');
    if (fb) {
      fb.textContent = '已复制 JSON 配置';
      setTimeout(() => (fb.textContent = ''), 1800);
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-mcp-copy-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.mcpCopyTarget || '';
      const targetEl = document.getElementById(targetId);
      const txt = targetEl?.textContent?.trim() || '';
      if (txt) {
        navigator.clipboard?.writeText(txt);
        flashCopyButton(btn);
      }
    });
  });

  renderMcpSection();
}
