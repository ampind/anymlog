import type { APIRoute } from 'astro';
import { getPublicSiteUrl } from '../../../../../lib/env';
import {
  disconnectOAuthProvider,
  getBackupConfigDecrypted,
  toBackupConfigPublicView,
} from '../../../../../lib/backup/config-repo';
import {
  buildOAuthAuthorizeUrl,
  type OAuthBackupProviderId,
} from '../../../../../lib/backup/providers/oauth-drives';

function isOAuthProvider(val: unknown): val is OAuthBackupProviderId {
  return val === 'google_drive' || val === 'onedrive' || val === 'dropbox';
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const body = (await request.json()) as { provider?: unknown };
    if (!isOAuthProvider(body.provider)) {
      return Response.json({ ok: false, error: '不支持的 OAuth 网盘类型' }, { status: 400 });
    }
    const cfg = await getBackupConfigDecrypted();
    const redirectUri = `${getPublicSiteUrl(url)}/api/studio/backup/oauth/callback`;
    const authorizeUrl = buildOAuthAuthorizeUrl(body.provider, cfg, redirectUri);
    return Response.json({ ok: true, authorizeUrl, redirectUri });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '生成授权链接失败' },
      { status: 400 }
    );
  }
};

export const DELETE: APIRoute = async ({ url }) => {
  const provider = url.searchParams.get('provider');
  if (!isOAuthProvider(provider)) {
    return Response.json({ ok: false, error: '缺少有效的网盘类型参数' }, { status: 400 });
  }
  const saved = await disconnectOAuthProvider(provider);
  return Response.json({ ok: true, config: toBackupConfigPublicView(saved) });
};
