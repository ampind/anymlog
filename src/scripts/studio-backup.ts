import { showStudioToast } from './studio-save-feedback';

type BackupProviderId = 'google_drive' | 'onedrive' | 'dropbox' | 's3' | 'webdav';

interface BackupConfigView {
  provider: BackupProviderId;
  remoteBasePath: string;
  autoIncremental: boolean;
  scheduledSnapshot: boolean;
  scheduleFrequency: 'daily' | 'weekly';
  scheduleTime: string;
  keepSnapshots: number;
  includeDrafts: boolean;
  encryptEnabled: boolean;
  hasEncryptionPassphrase: boolean;
  googleDrive: { clientId: string; hasClientSecret: boolean; connected: boolean; accountEmail?: string };
  onedrive: { clientId: string; hasClientSecret: boolean; connected: boolean; accountEmail?: string };
  dropbox: { clientId: string; hasClientSecret: boolean; connected: boolean; accountEmail?: string };
  s3: { endpoint: string; region: string; bucket: string; accessKeyId: string; hasSecretAccessKey: boolean; configured: boolean };
  webdav: { endpoint: string; username: string; hasPassword: boolean; configured: boolean };
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncDurationMs?: number;
  lastSyncSummary?: string;
  snapshots: Array<{ name: string; createdAt: string; sizeBytes: number; encrypted: boolean }>;
  logs: Array<{
    timestamp: string;
    trigger: string;
    status: 'ok' | 'error';
    uploadedCount: number;
    durationMs: number;
    summary: string;
  }>;
}

const PROVIDER_LABELS: Record<BackupProviderId, string> = {
  google_drive: 'Google Drive',
  onedrive: 'OneDrive',
  dropbox: 'Dropbox',
  s3: 'S3 兼容',
  webdav: 'WebDAV',
};

function formatBytes(n: number): string {
  if (!n || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatIsoLocal(iso?: string): string {
  if (!iso) return '暂无记录';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function bl(zhCn: string, zhTw: string, en: string): string {
  const loc = (window as unknown as { __ANYMLOG_LOCALE__?: string }).__ANYMLOG_LOCALE__ || 'zh-CN';
  return loc === 'en' ? en : loc === 'zh-TW' ? zhTw : zhCn;
}

export function initStudioBackup(): void {
  const root = document.getElementById('view-backup');
  if (!root) return;

  let currentConfig: BackupConfigView | null = null;
  let activeProvider: BackupProviderId = 'google_drive';

  const statusDot = document.getElementById('backup-status-dot');
  const statusHeadline = document.getElementById('backup-status-headline');
  const statusLast = document.getElementById('backup-status-last');
  const statusCounts = document.getElementById('backup-status-counts');
  const mobileSubtitle = document.getElementById('mobile-more-backup-subtitle');

  const oauthPanel = document.getElementById('backup-panel-oauth');
  const s3Panel = document.getElementById('backup-panel-s3');
  const webdavPanel = document.getElementById('backup-panel-webdav');
  const oauthStatusBar = document.getElementById('backup-oauth-status-bar');
  const oauthBadge = document.getElementById('backup-oauth-account-badge');
  const btnOAuthConnect = document.getElementById('btn-backup-oauth-connect') as HTMLButtonElement | null;
  const btnOAuthDisconnect = document.getElementById('btn-backup-oauth-disconnect') as HTMLButtonElement | null;

  const callbackInput = document.getElementById('backup-oauth-callback-url') as HTMLInputElement | null;
  const oauthClientId = document.getElementById('backup-oauth-client-id') as HTMLInputElement | null;
  const oauthClientSecret = document.getElementById('backup-oauth-client-secret') as HTMLInputElement | null;
  const s3Endpoint = document.getElementById('backup-s3-endpoint') as HTMLInputElement | null;
  const s3Bucket = document.getElementById('backup-s3-bucket') as HTMLInputElement | null;
  const s3Region = document.getElementById('backup-s3-region') as HTMLInputElement | null;
  const s3AccessKey = document.getElementById('backup-s3-access-key') as HTMLInputElement | null;
  const s3SecretKey = document.getElementById('backup-s3-secret-key') as HTMLInputElement | null;
  const davEndpoint = document.getElementById('backup-webdav-endpoint') as HTMLInputElement | null;
  const davUsername = document.getElementById('backup-webdav-username') as HTMLInputElement | null;
  const davPassword = document.getElementById('backup-webdav-password') as HTMLInputElement | null;
  const remotePathInput = document.getElementById('backup-remote-path') as HTMLInputElement | null;

  const autoIncrInput = document.getElementById('backup-auto-incremental') as HTMLInputElement | null;
  const schedSnapInput = document.getElementById('backup-scheduled-snapshot') as HTMLInputElement | null;
  const schedFreqSelect = document.getElementById('backup-schedule-freq') as HTMLSelectElement | null;
  const schedTimeInput = document.getElementById('backup-schedule-time') as HTMLInputElement | null;
  const keepSnapSelect = document.getElementById('backup-keep-snapshots') as HTMLSelectElement | null;
  const includeDraftsInput = document.getElementById('backup-include-drafts') as HTMLInputElement | null;
  const encryptInput = document.getElementById('backup-encrypt-enabled') as HTMLInputElement | null;
  const encryptWrap = document.getElementById('backup-encrypt-passphrase-wrap');
  const encryptPassInput = document.getElementById('backup-encrypt-passphrase') as HTMLInputElement | null;
  const tzLabel = document.getElementById('backup-timezone-label');

  const snapshotsListEl = document.getElementById('backup-snapshots-list');
  const logsListEl = document.getElementById('backup-tab-logs');
  const btnRunNow = document.getElementById('btn-backup-run-now') as HTMLButtonElement | null;
  const btnTest = document.getElementById('btn-backup-test') as HTMLButtonElement | null;
  const btnSave = document.getElementById('btn-backup-save') as HTMLButtonElement | null;
  const form = document.getElementById('backup-config-form') as HTMLFormElement | null;

  function isOAuthProvider(p: BackupProviderId): boolean {
    return p === 'google_drive' || p === 'onedrive' || p === 'dropbox';
  }

  function renderProviderFields(p: BackupProviderId): void {
    activeProvider = p;
    root.querySelectorAll<HTMLButtonElement>('.backup-provider-btn').forEach((btn) => {
      const selected = btn.dataset.backupProvider === p;
      btn.classList.toggle('bg-secondary-container/60', selected);
      btn.classList.toggle('border-primary', selected);
      btn.classList.toggle('text-primary', selected);
      btn.classList.toggle('font-medium', selected);
    });

    const isOAuth = isOAuthProvider(p);
    if (oauthPanel) oauthPanel.hidden = !isOAuth;
    if (oauthStatusBar) oauthStatusBar.hidden = !isOAuth;
    if (s3Panel) s3Panel.hidden = p !== 's3';
    if (webdavPanel) webdavPanel.hidden = p !== 'webdav';

    if (!currentConfig) return;
    if (isOAuth) {
      const info =
        p === 'google_drive'
          ? currentConfig.googleDrive
          : p === 'onedrive'
            ? currentConfig.onedrive
            : currentConfig.dropbox;
      if (oauthClientId) oauthClientId.value = info.clientId || '';
      if (oauthClientSecret) {
        oauthClientSecret.value = '';
        oauthClientSecret.placeholder = info.hasClientSecret
          ? bl('已安全保存（留空保持不变）', '已安全儲存（留空保持不變）', 'Saved securely (leave blank to keep)')
          : bl('填入应用 Client Secret', '填入應用 Client Secret', 'Enter Client Secret');
      }
      if (oauthBadge) {
        oauthBadge.textContent = info.connected
          ? bl(`● 已关联账号：${info.accountEmail || '已授权'}`, `● 已連結帳號：${info.accountEmail || '已授權'}`, `● Connected: ${info.accountEmail || 'Authorized'}`)
          : bl('尚未关联账号', '尚未連結帳號', 'Not connected');
        oauthBadge.classList.toggle('text-primary', info.connected);
        oauthBadge.classList.toggle('bg-secondary-container/50', info.connected);
      }
      if (btnOAuthConnect) btnOAuthConnect.textContent = info.connected ? bl('重新授权', '重新授權', 'Reconnect') : bl('关联账号', '連結帳號', 'Connect Account');
      if (btnOAuthDisconnect) btnOAuthDisconnect.hidden = !info.connected;
    } else if (p === 's3') {
      if (s3Endpoint) s3Endpoint.value = currentConfig.s3.endpoint || '';
      if (s3Bucket) s3Bucket.value = currentConfig.s3.bucket || '';
      if (s3Region) s3Region.value = currentConfig.s3.region || 'auto';
      if (s3AccessKey) s3AccessKey.value = currentConfig.s3.accessKeyId || '';
      if (s3SecretKey) {
        s3SecretKey.value = '';
        s3SecretKey.placeholder = currentConfig.s3.hasSecretAccessKey ? '已安全保存（留空保持不变）' : 'Secret Access Key';
      }
    } else if (p === 'webdav') {
      if (davEndpoint) davEndpoint.value = currentConfig.webdav.endpoint || '';
      if (davUsername) davUsername.value = currentConfig.webdav.username || '';
      if (davPassword) {
        davPassword.value = '';
        davPassword.placeholder = currentConfig.webdav.hasPassword ? '已安全保存（留空保持不变）' : '应用密码';
      }
    }
  }

  function renderOverview(cfg: BackupConfigView, stats?: { postCount: number; mediaCount: number }): void {
    const p = cfg.provider;
    const ready =
      p === 'google_drive'
        ? cfg.googleDrive.connected
        : p === 'onedrive'
          ? cfg.onedrive.connected
          : p === 'dropbox'
            ? cfg.dropbox.connected
            : p === 's3'
              ? cfg.s3.configured
              : cfg.webdav.configured;

    if (statusDot) {
      statusDot.className = ready
        ? 'w-2 h-2 rounded-full bg-primary shrink-0'
        : 'w-2 h-2 rounded-full bg-outline shrink-0';
    }
    if (statusHeadline) {
      statusHeadline.textContent = ready
        ? bl(
            `已连接 · ${PROVIDER_LABELS[p]}（${cfg.autoIncremental ? '增量同步就绪' : '手动/定时模式'}）`,
            `已連線 · ${PROVIDER_LABELS[p]}（${cfg.autoIncremental ? '增量同步就緒' : '手動/排程模式'}）`,
            `Connected · ${PROVIDER_LABELS[p]} (${cfg.autoIncremental ? 'Auto-sync ready' : 'Manual / Scheduled'})`
          )
        : bl(`未完成连接 · ${PROVIDER_LABELS[p]}`, `尚未完成連線 · ${PROVIDER_LABELS[p]}`, `Not connected · ${PROVIDER_LABELS[p]}`);
    }
    if (statusLast) {
      const dur = cfg.lastSyncDurationMs ? ` · ${(cfg.lastSyncDurationMs / 1000).toFixed(1)}s` : '';
      statusLast.textContent = cfg.lastSyncAt
        ? bl(`上次同步：${formatIsoLocal(cfg.lastSyncAt)}${dur}`, `上次同步：${formatIsoLocal(cfg.lastSyncAt)}${dur}`, `Last sync: ${formatIsoLocal(cfg.lastSyncAt)}${dur}`)
        : bl('上次同步：暂无记录', '上次同步：尚無紀錄', 'Last sync: Never');
    }
    if (statusCounts && stats) {
      statusCounts.textContent = bl(
        `${stats.postCount} 篇文章 · ${stats.mediaCount} 个媒体 · ${cfg.snapshots.length} 份历史快照`,
        `${stats.postCount} 篇文章 · ${stats.mediaCount} 個媒體 · ${cfg.snapshots.length} 份歷史快照`,
        `${stats.postCount} posts · ${stats.mediaCount} media · ${cfg.snapshots.length} snapshots`
      );
    }
    if (mobileSubtitle) {
      mobileSubtitle.textContent = ready
        ? bl(`${PROVIDER_LABELS[p]} · 已同步`, `${PROVIDER_LABELS[p]} · 已同步`, `${PROVIDER_LABELS[p]} · Synced`)
        : bl('未配置', '未設定', 'Not set');
    }

    if (snapshotsListEl) {
      if (!cfg.snapshots || cfg.snapshots.length === 0) {
        snapshotsListEl.innerHTML = `<p class="py-6 text-center font-body text-body-sm text-on-surface-variant">${bl(
          '暂无云端历史快照记录，点击上方「立即备份」即可生成首份快照',
          '暫無雲端歷史快照紀錄，點擊上方「立即備份」即可產生首份快照',
          'No cloud snapshots yet — click "Back Up Now" above to create your first snapshot'
        )}</p>`;
      } else {
        snapshotsListEl.innerHTML = cfg.snapshots
          .map(
            (s) => `
          <div class="py-3 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="font-mono text-[13px] text-on-surface truncate">${escapeHtml(formatIsoLocal(s.createdAt))}</div>
              <div class="font-body text-[12px] text-on-surface-variant">
                ${bl('文字与配置快照', '文字與設定快照', 'Text & config snapshot')} · ${formatBytes(s.sizeBytes)} · ${s.encrypted ? bl('端到端加密', '端對端加密', 'Encrypted') : bl('明文', '明文', 'Plaintext')}
              </div>
            </div>
            <button
              type="button"
              data-restore-snapshot="${escapeHtml(s.name)}"
              class="shrink-0 px-3 py-1 rounded border border-accent/40 font-body text-[12px] text-accent hover:bg-accent/5 transition-colors"
            >
              ${bl('恢复此版', '還原此版', 'Restore')}
            </button>
          </div>`
          )
          .join('');
      }
    }

    if (logsListEl) {
      if (!cfg.logs || cfg.logs.length === 0) {
        logsListEl.innerHTML = `<p class="py-6 text-center font-body text-body-sm text-on-surface-variant">${bl('暂无同步日志记录', '暫無同步日誌紀錄', 'No sync logs yet')}</p>`;
      } else {
        logsListEl.innerHTML = cfg.logs
          .map(
            (l) => `
          <div class="py-3 flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="font-body text-[13px] text-on-surface">${escapeHtml(l.summary)}</div>
              <div class="font-mono text-[12px] text-on-surface-variant mt-0.5">
                ${escapeHtml(formatIsoLocal(l.timestamp))} · ${escapeHtml(l.trigger)} · ${(l.durationMs / 1000).toFixed(1)}s
              </div>
            </div>
            <span class="shrink-0 px-2 py-0.5 rounded font-mono text-[11px] ${
              l.status === 'ok'
                ? 'bg-secondary-container text-primary'
                : 'bg-accent/10 text-accent'
            }">${l.status === 'ok' ? bl('成功', '成功', 'OK') : bl('失败', '失敗', 'Failed')}</span>
          </div>`
          )
          .join('');
      }
    }
  }

  function applyConfigToForm(cfg: BackupConfigView, stats?: { postCount: number; mediaCount: number }): void {
    currentConfig = cfg;
    if (remotePathInput) remotePathInput.value = cfg.remoteBasePath || '/AnyMlog-Backup';
    if (autoIncrInput) autoIncrInput.checked = cfg.autoIncremental;
    if (schedSnapInput) schedSnapInput.checked = cfg.scheduledSnapshot;
    if (schedFreqSelect) schedFreqSelect.value = cfg.scheduleFrequency;
    if (schedTimeInput) schedTimeInput.value = cfg.scheduleTime || '03:00';
    if (keepSnapSelect) keepSnapSelect.value = String(cfg.keepSnapshots || 14);
    if (includeDraftsInput) includeDraftsInput.checked = cfg.includeDrafts;
    if (encryptInput) encryptInput.checked = cfg.encryptEnabled;
    if (encryptWrap) encryptWrap.hidden = !cfg.encryptEnabled;
    if (encryptPassInput) {
      encryptPassInput.value = '';
      encryptPassInput.placeholder = cfg.hasEncryptionPassphrase ? '已安全保存（留空保持不变）' : '设置高强度备份口令';
    }
    renderProviderFields(cfg.provider);
    renderOverview(cfg, stats);
  }

  async function loadBackupState(): Promise<void> {
    try {
      const res = await fetch('/api/studio/backup');
      const data = await res.json();
      if (!res.ok || !data.ok) return;
      if (callbackInput && data.callbackUrl) callbackInput.value = data.callbackUrl;
      if (tzLabel && data.timeZone) tzLabel.textContent = bl(`跟随站点时区 (${data.timeZone})`, `跟隨站點時區 (${data.timeZone})`, `Site time zone (${data.timeZone})`);
      applyConfigToForm(data.config, data.stats);
    } catch (err) {
      console.warn('[studio-backup] load failed:', err);
    }
  }

  function collectPatchPayload(): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      provider: activeProvider,
      remoteBasePath: remotePathInput?.value || '/AnyMlog-Backup',
      autoIncremental: Boolean(autoIncrInput?.checked),
      scheduledSnapshot: Boolean(schedSnapInput?.checked),
      scheduleFrequency: schedFreqSelect?.value === 'weekly' ? 'weekly' : 'daily',
      scheduleTime: schedTimeInput?.value || '03:00',
      keepSnapshots: Number(keepSnapSelect?.value || 14),
      includeDrafts: Boolean(includeDraftsInput?.checked),
      encryptEnabled: Boolean(encryptInput?.checked),
    };
    if (encryptPassInput?.value.trim()) {
      payload.encryptionPassphrase = encryptPassInput.value.trim();
    }

    if (isOAuthProvider(activeProvider)) {
      const key = activeProvider === 'google_drive' ? 'googleDrive' : activeProvider;
      payload[key] = {
        clientId: oauthClientId?.value.trim() || '',
        ...(oauthClientSecret?.value.trim() ? { clientSecret: oauthClientSecret.value.trim() } : {}),
      };
    } else if (activeProvider === 's3') {
      payload.s3 = {
        endpoint: s3Endpoint?.value.trim() || '',
        bucket: s3Bucket?.value.trim() || '',
        region: s3Region?.value.trim() || 'auto',
        accessKeyId: s3AccessKey?.value.trim() || '',
        ...(s3SecretKey?.value.trim() ? { secretAccessKey: s3SecretKey.value.trim() } : {}),
      };
    } else if (activeProvider === 'webdav') {
      payload.webdav = {
        endpoint: davEndpoint?.value.trim() || '',
        username: davUsername?.value.trim() || '',
        ...(davPassword?.value.trim() ? { password: davPassword.value.trim() } : {}),
      };
    }
    return payload;
  }

  async function saveCurrentForm(silent = false): Promise<boolean> {
    if (btnSave) btnSave.disabled = true;
    try {
      const res = await fetch('/api/studio/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(collectPatchPayload()),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showStudioToast(data.error || '保存备份配置失败', 'error');
        return false;
      }
      applyConfigToForm(data.config);
      if (!silent) showStudioToast('备份设置已保存');
      return true;
    } catch {
      showStudioToast('网络异常，保存失败', 'error');
      return false;
    } finally {
      if (btnSave) btnSave.disabled = false;
    }
  }

  // Bind UI Events
  root.querySelectorAll<HTMLButtonElement>('.backup-provider-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.backupProvider as BackupProviderId | undefined;
      if (p) renderProviderFields(p);
    });
  });

  encryptInput?.addEventListener('change', () => {
    if (encryptWrap) encryptWrap.hidden = !encryptInput.checked;
  });

  document.getElementById('btn-backup-copy-callback')?.addEventListener('click', async () => {
    if (!callbackInput) return;
    try {
      await navigator.clipboard.writeText(callbackInput.value);
      showStudioToast('已复制 OAuth 回调地址');
    } catch {
      callbackInput.select();
      showStudioToast('请手动复制选中的回调地址');
    }
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    void saveCurrentForm(false);
  });

  btnOAuthConnect?.addEventListener('click', async () => {
    if (!isOAuthProvider(activeProvider)) return;
    const saved = await saveCurrentForm(true);
    if (!saved) return;
    try {
      const res = await fetch('/api/studio/backup/oauth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: activeProvider }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.authorizeUrl) {
        showStudioToast(data.error || '无法发起账号授权', 'error');
        return;
      }
      window.location.href = data.authorizeUrl;
    } catch {
      showStudioToast('发起授权请求失败', 'error');
    }
  });

  btnOAuthDisconnect?.addEventListener('click', async () => {
    if (!isOAuthProvider(activeProvider)) return;
    if (!window.confirm(`确定解除当前 ${PROVIDER_LABELS[activeProvider]} 账号关联吗？`)) return;
    try {
      const res = await fetch(`/api/studio/backup/oauth/start?provider=${encodeURIComponent(activeProvider)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        applyConfigToForm(data.config);
        showStudioToast('已解除账号关联');
      }
    } catch {
      showStudioToast('解除关联失败', 'error');
    }
  });

  btnTest?.addEventListener('click', async () => {
    const saved = await saveCurrentForm(true);
    if (!saved) return;
    if (btnTest) btnTest.disabled = true;
    try {
      const res = await fetch('/api/studio/backup/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test' }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showStudioToast(data.detail || '连接测试成功');
      } else {
        showStudioToast(data.error || '连接测试失败', 'error');
      }
    } catch {
      showStudioToast('连接测试请求失败', 'error');
    } finally {
      if (btnTest) btnTest.disabled = false;
    }
  });

  btnRunNow?.addEventListener('click', async () => {
    if (btnRunNow) btnRunNow.disabled = true;
    showStudioToast('正在执行云端增量备份与快照…');
    try {
      const res = await fetch('/api/studio/backup/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'snapshot' }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        applyConfigToForm(data.config, data.stats);
        showStudioToast('云端备份与历史快照已完成');
      } else {
        if (data.config) applyConfigToForm(data.config);
        showStudioToast(data.error || '备份失败', 'error');
      }
    } catch {
      showStudioToast('备份请求异常', 'error');
    } finally {
      if (btnRunNow) btnRunNow.disabled = false;
    }
  });

  // Dual Tab Switcher (Snapshots / Logs)
  root.querySelectorAll<HTMLButtonElement>('.backup-subtab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const target = tabBtn.dataset.backupTab;
      root.querySelectorAll<HTMLButtonElement>('.backup-subtab').forEach((b) => {
        const active = b.dataset.backupTab === target;
        b.classList.toggle('border-primary', active);
        b.classList.toggle('border-transparent', !active);
        b.classList.toggle('text-on-surface', active);
        b.classList.toggle('font-medium', active);
        b.classList.toggle('text-on-surface-variant', !active);
      });
      const snapTab = document.getElementById('backup-tab-snapshots');
      if (snapTab) snapTab.hidden = target !== 'snapshots';
      if (logsListEl) logsListEl.hidden = target !== 'logs';
    });
  });

  // Cloud snapshot restore
  snapshotsListEl?.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-restore-snapshot]');
    if (!btn) return;
    const snapshotName = btn.dataset.restoreSnapshot;
    if (!snapshotName) return;
    if (!window.confirm(`确定恢复云端快照「${snapshotName}」吗？\n恢复前会自动在本地留存一份回滚安全副本。`)) {
      return;
    }
    const passphrase = snapshotName.endsWith('.enc')
      ? window.prompt('该快照已加密，请输入备份口令（留空则使用当前已保存口令）：') || undefined
      : undefined;
    btn.disabled = true;
    try {
      const res = await fetch('/api/studio/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshotName, passphrase }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        if (data.config) applyConfigToForm(data.config);
        showStudioToast(`已成功恢复 ${data.restoredCount} 个文件，即将刷新页面`);
        window.setTimeout(() => window.location.reload(), 900);
      } else {
        showStudioToast(data.error || '恢复失败', 'error');
      }
    } finally {
      btn.disabled = false;
    }
  });

  // Local archive restore
  const restoreFileInput = document.getElementById('backup-restore-file-input') as HTMLInputElement | null;
  restoreFileInput?.addEventListener('change', async () => {
    const file = restoreFileInput.files?.[0];
    if (!file) return;
    if (!window.confirm(`确定导入本地备份包「${file.name}」并还原吗？\n恢复前会自动在本地留存一份回滚副本。`)) {
      restoreFileInput.value = '';
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    if (file.name.endsWith('.enc')) {
      const pwd = window.prompt('该备份包已加密，请输入备份口令（留空则使用当前已保存口令）：');
      if (pwd) fd.append('passphrase', pwd);
    }
    try {
      const res = await fetch('/api/studio/backup/restore', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data.ok) {
        showStudioToast(`已成功恢复 ${data.restoredCount} 个文件，即将刷新页面`);
        window.setTimeout(() => window.location.reload(), 900);
      } else {
        showStudioToast(data.error || '本地恢复失败', 'error');
      }
    } finally {
      restoreFileInput.value = '';
    }
  });

  // Surface OAuth callback toast if redirected back from provider
  const params = new URLSearchParams(window.location.search);
  const oauthOk = params.get('oauthOk');
  const oauthError = params.get('oauthError');
  if (oauthOk) {
    showStudioToast(`已成功关联 ${PROVIDER_LABELS[oauthOk as BackupProviderId] || oauthOk} 账号`);
  } else if (oauthError) {
    showStudioToast(`账号关联失败：${oauthError}`, 'error');
  }

  void loadBackupState();
}
