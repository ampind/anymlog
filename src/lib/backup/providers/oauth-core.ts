import { signHmacToken, verifyHmacToken } from '../../storage/crypto';
import { saveBackupConfig } from '../config-repo';
import type { BackupConfigDecrypted, OAuthDriveCredentials } from '../types';

export type OAuthBackupProviderId = 'google_drive' | 'onedrive' | 'dropbox';

interface OAuthStatePayload extends Record<string, unknown> {
  kind: 'backup_oauth_state';
  provider: OAuthBackupProviderId;
  exp: number;
}

const STATE_TTL_MS = 15 * 60 * 1000;

function getOAuthCreds(cfg: BackupConfigDecrypted, provider: OAuthBackupProviderId): OAuthDriveCredentials {
  if (provider === 'google_drive') return cfg.googleDrive;
  if (provider === 'onedrive') return cfg.onedrive;
  return cfg.dropbox;
}

export function buildOAuthAuthorizeUrl(
  provider: OAuthBackupProviderId,
  cfg: BackupConfigDecrypted,
  redirectUri: string
): string {
  const creds = getOAuthCreds(cfg, provider);
  if (!creds.clientId || !creds.clientSecret) {
    throw new Error('请先填写并保存 Client ID 与 Client Secret 后再点击关联账号');
  }

  const state = signHmacToken(
    {
      kind: 'backup_oauth_state',
      provider,
      exp: Date.now() + STATE_TTL_MS,
    } satisfies OAuthStatePayload,
    'admin'
  );

  if (provider === 'google_drive') {
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.searchParams.set('client_id', creds.clientId);
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('scope', 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email');
    u.searchParams.set('access_type', 'offline');
    u.searchParams.set('prompt', 'consent');
    u.searchParams.set('state', state);
    return u.toString();
  }

  if (provider === 'onedrive') {
    const u = new URL('https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
    u.searchParams.set('client_id', creds.clientId);
    u.searchParams.set('redirect_uri', redirectUri);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('scope', 'Files.ReadWrite User.Read offline_access');
    u.searchParams.set('state', state);
    return u.toString();
  }

  const u = new URL('https://www.dropbox.com/oauth2/authorize');
  u.searchParams.set('client_id', creds.clientId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('token_access_type', 'offline');
  u.searchParams.set('force_reapprove', 'true');
  u.searchParams.set('state', state);
  return u.toString();
}

export function verifyBackupOAuthState(state: string): OAuthBackupProviderId | null {
  const parsed = verifyHmacToken<OAuthStatePayload>(state, 'admin');
  if (!parsed || parsed.kind !== 'backup_oauth_state') return null;
  if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
  if (parsed.provider === 'google_drive' || parsed.provider === 'onedrive' || parsed.provider === 'dropbox') {
    return parsed.provider;
  }
  return null;
}

export async function exchangeOAuthCodeAndPersist(params: {
  provider: OAuthBackupProviderId;
  code: string;
  redirectUri: string;
  cfg: BackupConfigDecrypted;
  fetchImpl?: typeof fetch;
}): Promise<{ accountEmail?: string; accountName?: string }> {
  const fetchImpl = params.fetchImpl || fetch;
  const creds = getOAuthCreds(params.cfg, params.provider);
  if (!creds.clientId || !creds.clientSecret) {
    throw new Error('缺少 Client ID 或 Client Secret');
  }

  const form = new URLSearchParams();
  form.set('code', params.code);
  form.set('client_id', creds.clientId);
  form.set('client_secret', creds.clientSecret);
  form.set('redirect_uri', params.redirectUri);
  form.set('grant_type', 'authorization_code');

  const tokenUrl =
    params.provider === 'google_drive'
      ? 'https://oauth2.googleapis.com/token'
      : params.provider === 'onedrive'
        ? 'https://login.microsoftonline.com/common/oauth2/v2.0/token'
        : 'https://api.dropboxapi.com/oauth2/token';

  const res = await fetchImpl(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  if (!res.ok) {
    const errText = (await res.text()).slice(0, 240);
    throw new Error(`换取 OAuth Token 失败 (HTTP ${res.status}): ${errText}`);
  }
  const tokenJson = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  const accessToken = tokenJson.access_token || '';
  const refreshToken = tokenJson.refresh_token || creds.refreshToken;
  if (!accessToken || !refreshToken) {
    throw new Error('网盘未返回有效的 refresh_token，请确认已授予离线访问权限后重试');
  }
  if (
    params.provider === 'google_drive' &&
    typeof tokenJson.scope === 'string' &&
    !tokenJson.scope.includes('drive.file') &&
    !tokenJson.scope.includes('https://www.googleapis.com/auth/drive')
  ) {
    throw new Error('未勾选 Google 云端硬盘读写权限，请点击「关联账号」并在 Google 授权页勾选网盘权限复选框');
  }

  const expiresAt = Date.now() + Math.max(60, Number(tokenJson.expires_in || 3600) - 60) * 1000;
  let accountEmail: string | undefined;
  let accountName: string | undefined;

  try {
    if (params.provider === 'google_drive') {
      const me = await fetchImpl('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (me.ok) {
        const info = (await me.json()) as { email?: string; name?: string };
        accountEmail = info.email;
        accountName = info.name;
      }
    } else if (params.provider === 'onedrive') {
      const me = await fetchImpl('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (me.ok) {
        const info = (await me.json()) as { mail?: string; userPrincipalName?: string; displayName?: string };
        accountEmail = info.mail || info.userPrincipalName;
        accountName = info.displayName;
      }
    } else {
      const me = await fetchImpl('https://api.dropboxapi.com/2/users/get_current_account', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (me.ok) {
        const info = (await me.json()) as { email?: string; name?: { display_name?: string } };
        accountEmail = info.email;
        accountName = info.name?.display_name;
      }
    }
  } catch (err) {
    console.warn('[backup-oauth] Fetch profile skipped:', (err as Error)?.message || err);
  }

  const patchKey = params.provider === 'google_drive' ? 'googleDrive' : params.provider;
  await saveBackupConfig({
    provider: params.provider,
    [patchKey]: {
      refreshToken,
      accessToken,
      accessTokenExpiresAt: expiresAt,
      accountEmail,
      accountName,
    },
  });

  return { accountEmail, accountName };
}

export async function refreshAccessToken(
  provider: OAuthBackupProviderId,
  creds: OAuthDriveCredentials,
  fetchImpl: typeof fetch
): Promise<string> {
  if (creds.accessToken && creds.accessTokenExpiresAt && creds.accessTokenExpiresAt > Date.now() + 30_000) {
    return creds.accessToken;
  }
  if (!creds.refreshToken || !creds.clientId || !creds.clientSecret) {
    throw new Error('网盘尚未完成账号关联，请先点击「关联账号」');
  }

  const form = new URLSearchParams();
  form.set('client_id', creds.clientId);
  form.set('client_secret', creds.clientSecret);
  form.set('refresh_token', creds.refreshToken);
  form.set('grant_type', 'refresh_token');

  const url =
    provider === 'google_drive'
      ? 'https://oauth2.googleapis.com/token'
      : provider === 'onedrive'
        ? 'https://login.microsoftonline.com/common/oauth2/v2.0/token'
        : 'https://api.dropboxapi.com/oauth2/token';

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  if (!res.ok) {
    const errText = (await res.text()).slice(0, 200);
    throw new Error(`刷新网盘访问令牌失败 (HTTP ${res.status})，请重新授权：${errText}`);
  }
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error('刷新网盘令牌返回为空');
  creds.accessToken = data.access_token;
  creds.accessTokenExpiresAt = Date.now() + Math.max(60, Number(data.expires_in || 3600) - 60) * 1000;
  return data.access_token;
}

export function joinCleanPath(basePath: string, relPath: string): string {
  const clean = `${basePath}/${relPath}`.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/, '');
  return clean.startsWith('/') ? clean : `/${clean}`;
}

export async function readShortErrorDetail(res: Response): Promise<string> {
  try {
    const raw = (await res.text()).trim();
    if (!raw) return '';
    try {
      const parsed = JSON.parse(raw) as {
        error?: { message?: string } | string;
        error_description?: string;
        error_summary?: string;
      };
      if (typeof parsed.error === 'object' && parsed.error?.message) {
        return `：${parsed.error.message.slice(0, 140)}`;
      }
      if (parsed.error_description) return `：${parsed.error_description.slice(0, 140)}`;
      if (parsed.error_summary) return `：${parsed.error_summary.slice(0, 140)}`;
      if (typeof parsed.error === 'string') return `：${parsed.error.slice(0, 140)}`;
    } catch {
      // fallback to plain text snippet
    }
    return `：${raw.slice(0, 140)}`;
  } catch {
    return '';
  }
}
