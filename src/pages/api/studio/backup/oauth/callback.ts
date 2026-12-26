import type { APIRoute } from 'astro';
import { getPublicSiteUrl } from '../../../../../lib/env';
import { getBackupConfigDecrypted } from '../../../../../lib/backup/config-repo';
import {
  exchangeOAuthCodeAndPersist,
  verifyBackupOAuthState,
} from '../../../../../lib/backup/providers/oauth-drives';

export const GET: APIRoute = async ({ url, locals, redirect }) => {
  const studioPath = locals.studioPath || '/studio';
  const errParam = url.searchParams.get('error');
  if (errParam) {
    return redirect(`${studioPath}?tab=view-backup&oauthError=${encodeURIComponent(errParam)}`, 302);
  }

  const code = (url.searchParams.get('code') || '').trim();
  const state = (url.searchParams.get('state') || '').trim();
  const provider = verifyBackupOAuthState(state);
  if (!code || !provider) {
    return redirect(
      `${studioPath}?tab=view-backup&oauthError=${encodeURIComponent('授权状态校验失败或已过期，请重新发起关联')}`,
      302
    );
  }

  try {
    const cfg = await getBackupConfigDecrypted();
    const redirectUri = `${getPublicSiteUrl(url)}/api/studio/backup/oauth/callback`;
    await exchangeOAuthCodeAndPersist({
      provider,
      code,
      redirectUri,
      cfg,
    });
    return redirect(`${studioPath}?tab=view-backup&oauthOk=${encodeURIComponent(provider)}`, 302);
  } catch (err: unknown) {
    const msg = (err as Error)?.message || '授权换取令牌失败';
    return redirect(`${studioPath}?tab=view-backup&oauthError=${encodeURIComponent(msg.slice(0, 120))}`, 302);
  }
};
