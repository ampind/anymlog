export interface HeadlessApiTokenItem {
  id: string;
  clientName: string;
  tokenPrefix: string;
  tokenValue: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface HeadlessApiLogItem {
  id: string;
  timestamp: string;
  clientName: string;
  endpoint: string;
  status: 'ok' | 'error';
  durationMs: number;
  summary: string;
}

export interface HeadlessApiViewPayload {
  enabled: boolean;
  baseEndpoint: string;
  tokens: HeadlessApiTokenItem[];
  recentCalls: HeadlessApiLogItem[];
  skillMarkdown: string;
  curlExamples: string;
}

function hl(zhCn: string, zhTw: string, en: string): string {
  const loc = typeof window !== 'undefined' ? (window as any).__ANYMLOG_LOCALE__ : 'zh-CN';
  if (loc === 'en') return en;
  if (loc === 'zh-TW') return zhTw;
  return zhCn;
}

function getDateLocale(): string {
  const loc = typeof window !== 'undefined' ? (window as any).__ANYMLOG_LOCALE__ : 'zh-CN';
  if (loc === 'en') return 'en-US';
  if (loc === 'zh-TW') return 'zh-TW';
  return 'zh-CN';
}

export function initStudioHeadlessApi(options: {
  initialState: HeadlessApiViewPayload;
  showToast: (msg: string) => void;
}) {
  const { showToast } = options;
  let state: HeadlessApiViewPayload = options.initialState;
  let activeTab: 'skill' | 'curl' = 'skill';

  const toggleBtn = document.getElementById('btn-headless-toggle') as HTMLButtonElement | null;
  const endpointCode = document.getElementById('headless-endpoint-code');
  const copyUrlBtn = document.getElementById('btn-copy-headless-url');
  const newTokenForm = document.getElementById('headless-new-token-form') as HTMLFormElement | null;
  const newClientInput = document.getElementById('headless-new-client-name') as HTMLInputElement | null;
  const onetimeBanner = document.getElementById('headless-onetime-banner');
  const onetimeSecret = document.getElementById('headless-onetime-secret');
  const copyOnetimeBtn = document.getElementById('btn-copy-headless-onetime');
  const tokenListEl = document.getElementById('headless-token-list');
  const tabSkillBtn = document.getElementById('btn-headless-tab-skill');
  const tabCurlBtn = document.getElementById('btn-headless-tab-curl');
  const copySnippetBtn = document.getElementById('btn-copy-headless-snippet');
  const snippetHint = document.getElementById('headless-snippet-hint');
  const snippetCode = document.getElementById('headless-snippet-code');
  const logsEl = document.getElementById('headless-call-logs');

  if (!toggleBtn || !tokenListEl || !snippetCode || !logsEl) return;

  function renderToggle() {
    if (!toggleBtn) return;
    toggleBtn.setAttribute('aria-checked', state.enabled ? 'true' : 'false');
    toggleBtn.className = state.enabled
      ? 'inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-full font-body text-label-md transition-colors bg-primary text-on-primary'
      : 'inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-full font-body text-label-md transition-colors bg-surface border border-outline-variant text-on-surface-variant';
    const span = toggleBtn.querySelector('span');
    if (span) {
      span.textContent = state.enabled
        ? hl('Headless API 已启用', 'Headless API 已啟用', 'Headless API Enabled')
        : hl('Headless API 已暂停', 'Headless API 已暫停', 'Headless API Paused');
    }
  }

  function renderTokens() {
    if (!tokenListEl) return;
    tokenListEl.replaceChildren();
    if (!state.tokens.length) {
      const empty = document.createElement('li');
      empty.className = 'py-gutter-md font-body text-body-sm text-on-surface-variant';
      empty.textContent = hl(
        '尚未签发独立令牌。可为 Orca、Claude Code、iOS 快捷指令等分别新建令牌。',
        '尚未簽發獨立權杖。可為 Orca、Claude Code、iOS 捷徑等分別新建權杖。',
        'No tokens issued yet. Create separate tokens for Orca, Claude Code, iOS Shortcuts, etc.'
      );
      tokenListEl.appendChild(empty);
      return;
    }

    state.tokens.forEach((tok) => {
      const li = document.createElement('li');
      li.className = 'py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm';

      const info = document.createElement('div');
      info.className = 'flex flex-wrap items-center gap-x-gutter-md gap-y-1 min-w-0';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'font-body text-body-sm font-medium text-on-surface shrink-0';
      nameSpan.textContent = tok.clientName;

      const prefixCode = document.createElement('code');
      prefixCode.className =
        'px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface-variant shrink-0';
      prefixCode.textContent = tok.tokenPrefix;

      const metaSpan = document.createElement('span');
      metaSpan.className = 'font-mono text-label-md text-on-surface-variant';
      const created = new Date(tok.createdAt).toLocaleString(getDateLocale(), { hour12: false });
      const lastUsed = tok.lastUsedAt
        ? new Date(tok.lastUsedAt).toLocaleString(getDateLocale(), { hour12: false })
        : hl('尚未使用', '尚未使用', 'Never');
      metaSpan.textContent = hl(
        `创建于 ${created} · 最近调用 ${lastUsed}`,
        `建立於 ${created} · 最近呼叫 ${lastUsed}`,
        `Created ${created} · Last used ${lastUsed}`
      );

      info.append(nameSpan, prefixCode, metaSpan);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-gutter-xs';

      if (tok.tokenValue) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className =
          'px-gutter-sm py-1 rounded border border-outline-variant bg-surface font-body text-label-md text-primary hover:border-primary transition-colors';
        copyBtn.textContent = hl('复制令牌', '複製權杖', 'Copy Token');
        copyBtn.addEventListener('click', async () => {
          await navigator.clipboard.writeText(tok.tokenValue);
          showToast(hl(`已复制 ${tok.clientName} 的完整令牌`, `已複製 ${tok.clientName} 的完整權杖`, `Copied full token for ${tok.clientName}`));
        });
        actions.appendChild(copyBtn);
      }

      const revokeBtn = document.createElement('button');
      revokeBtn.type = 'button';
      revokeBtn.className =
        'px-gutter-sm py-1 rounded border border-outline-variant bg-surface font-body text-label-md text-accent hover:border-accent transition-colors';
      revokeBtn.textContent = hl('吊销', '撤銷', 'Revoke');
      revokeBtn.addEventListener('click', async () => {
        const res = await fetch('/api/studio/headless-api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'revokeToken', tokenId: tok.id }),
        });
        const data = await res.json();
        if (data.ok) {
          state = { ...state, tokens: data.tokens || [], recentCalls: data.recentCalls || [] };
          renderAll();
          showToast(hl(`已吊销令牌 ${tok.clientName}`, `已撤銷權杖 ${tok.clientName}`, `Revoked token ${tok.clientName}`));
        } else {
          showToast(data.error || hl('吊销失败', '撤銷失敗', 'Failed to revoke'));
        }
      });
      actions.appendChild(revokeBtn);

      li.append(info, actions);
      tokenListEl.appendChild(li);
    });
  }

  function renderSnippet() {
    if (!snippetCode) return;
    const isSkill = activeTab === 'skill';
    if (tabSkillBtn && tabCurlBtn) {
      tabSkillBtn.className = isSkill
        ? 'px-gutter-md py-1 rounded bg-primary text-on-primary font-body text-label-md transition-colors'
        : 'px-gutter-md py-1 rounded bg-surface border border-outline-variant text-on-surface-variant hover:border-primary font-body text-label-md transition-colors';
      tabCurlBtn.className = !isSkill
        ? 'px-gutter-md py-1 rounded bg-primary text-on-primary font-body text-label-md transition-colors'
        : 'px-gutter-md py-1 rounded bg-surface border border-outline-variant text-on-surface-variant hover:border-primary font-body text-label-md transition-colors';
    }
    if (snippetHint) {
      snippetHint.textContent = isSkill
        ? hl(
            '适用于 Orca、Claude Code、Codex、Cursor、OpenCode、Antigravity 等所有支持 SKILL.md 与终端 curl 的 Agent。保存为 SKILL.md 并配置 MR_SONG_URL 与 MR_SONG_API_TOKEN 即可开箱使用。',
            '適用於 Orca、Claude Code、Codex、Cursor、OpenCode、Antigravity 等所有支援 SKILL.md 與終端 curl 的 Agent。儲存為 SKILL.md 並設定 MR_SONG_URL 與 MR_SONG_API_TOKEN 即可開箱使用。',
            'Works with Orca, Claude Code, Codex, Cursor, OpenCode, Antigravity, and any Agent supporting SKILL.md & curl. Save as SKILL.md and set MR_SONG_URL & MR_SONG_API_TOKEN.'
          )
        : hl(
            '可直接用于终端脚本、iOS 快捷指令或自建 Telegram / 飞书 Bot，支持原图直传、多轮改稿与 autoPublish 单次极速发帖。',
            '可直接用於終端腳本、iOS 捷徑或自建 Telegram / 飛書 Bot，支援原圖直傳、多輪改稿與 autoPublish 單次極速發佈。',
            'Ready for shell scripts, iOS Shortcuts, or custom bots with raw image upload, multi-turn drafting, and autoPublish one-shot posting.'
          );
    }
    snippetCode.textContent = isSkill ? state.skillMarkdown : state.curlExamples;
  }

  function renderLogs() {
    if (!logsEl) return;
    logsEl.replaceChildren();
    if (!state.recentCalls.length) {
      const empty = document.createElement('li');
      empty.className = 'py-gutter-md font-body text-body-sm text-on-surface-variant';
      empty.textContent = hl('暂无 Headless API 调用记录。', '暫無 Headless API 呼叫紀錄。', 'No Headless API calls yet.');
      logsEl.appendChild(empty);
      return;
    }

    state.recentCalls.forEach((log) => {
      const li = document.createElement('li');
      li.className = 'py-2 flex flex-col gap-0.5';

      const top = document.createElement('div');
      top.className = 'flex items-center justify-between gap-2';

      const left = document.createElement('span');
      left.className = 'font-mono text-mono-sm text-on-surface truncate';
      left.textContent = `${log.clientName} · ${log.endpoint}`;

      const badge = document.createElement('span');
      badge.className =
        log.status === 'ok'
          ? 'px-2 py-0.5 rounded bg-secondary-container/70 font-mono text-label-md text-primary shrink-0'
          : 'px-2 py-0.5 rounded bg-error-container/70 font-mono text-label-md text-error shrink-0';
      badge.textContent = `${log.status.toUpperCase()} · ${log.durationMs}ms`;

      top.append(left, badge);

      const bottom = document.createElement('span');
      bottom.className = 'font-body text-label-md text-on-surface-variant truncate';
      const ts = new Date(log.timestamp).toLocaleString(getDateLocale(), { hour12: false });
      bottom.textContent = `${ts} · ${log.summary}`;

      li.append(top, bottom);
      logsEl.appendChild(li);
    });
  }

  function renderAll() {
    renderToggle();
    renderTokens();
    renderSnippet();
    renderLogs();
  }

  toggleBtn.addEventListener('click', async () => {
    const nextEnabled = !state.enabled;
    const res = await fetch('/api/studio/headless-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle', enabled: nextEnabled }),
    });
    const data = await res.json();
    if (data.ok) {
      state.enabled = Boolean(data.enabled);
      renderToggle();
      showToast(
        state.enabled
          ? hl('Headless API 已启用', 'Headless API 已啟用', 'Headless API Enabled')
          : hl('Headless API 已暂停', 'Headless API 已暫停', 'Headless API Paused')
      );
    } else {
      showToast(data.error || hl('切换状态失败', '切換狀態失敗', 'Failed to toggle'));
    }
  });

  copyUrlBtn?.addEventListener('click', async () => {
    const text = endpointCode?.textContent?.trim() || state.baseEndpoint;
    await navigator.clipboard.writeText(text);
    showToast(hl('已复制 Headless API 基址', '已複製 Headless API 位址', 'Copied Headless API base URL'));
  });

  newTokenForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const clientName = newClientInput?.value.trim() || 'Orca';
    const res = await fetch('/api/studio/headless-api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'createToken', clientName }),
    });
    const data = await res.json();
    if (data.ok && data.created) {
      state = {
        ...state,
        tokens: data.tokens || [],
        recentCalls: data.recentCalls || [],
        skillMarkdown: data.skillMarkdown || state.skillMarkdown,
        curlExamples: data.curlExamples || state.curlExamples,
      };
      if (newClientInput) newClientInput.value = '';
      if (onetimeSecret) onetimeSecret.textContent = data.created.token;
      if (onetimeBanner) onetimeBanner.hidden = false;
      renderAll();
      showToast(hl(`已为 ${data.created.clientName} 签发独立令牌`, `已為 ${data.created.clientName} 簽發獨立權杖`, `Issued token for ${data.created.clientName}`));
    } else {
      showToast(data.error || hl('签发令牌失败', '簽發權杖失敗', 'Failed to issue token'));
    }
  });

  copyOnetimeBtn?.addEventListener('click', async () => {
    const secret = onetimeSecret?.textContent?.trim();
    if (!secret) return;
    await navigator.clipboard.writeText(secret);
    showToast(hl('已复制完整令牌', '已複製完整權杖', 'Copied full token'));
  });

  tabSkillBtn?.addEventListener('click', () => {
    activeTab = 'skill';
    renderSnippet();
  });

  tabCurlBtn?.addEventListener('click', () => {
    activeTab = 'curl';
    renderSnippet();
  });

  copySnippetBtn?.addEventListener('click', async () => {
    const content = activeTab === 'skill' ? state.skillMarkdown : state.curlExamples;
    await navigator.clipboard.writeText(content);
    showToast(
      activeTab === 'skill'
        ? hl('已复制通用 Agent SKILL.md 模板', '已複製通用 Agent SKILL.md 範本', 'Copied Agent SKILL.md template')
        : hl('已复制 cURL 示例', '已複製 cURL 範例', 'Copied cURL examples')
    );
  });

  renderAll();
}
