import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../../lib/auth/rate-limit';
import {
  createOAuthConsentCsrf,
  issueOAuthAuthorizationCode,
  renderOAuthConsentHtml,
  validateClientAndRedirectUri,
  verifyOAuthConsentCsrf,
} from '../../../../lib/mcp/oauth';
import { getMcpConfig, verifyAdminPassword } from '../../../../lib/storage/config-repo';

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
      'X-Frame-Options': 'DENY',
    },
  });
}

export const GET: APIRoute = async ({ url, locals }) => {
  const responseType = (url.searchParams.get('response_type') || 'code').trim();
  const clientId = (url.searchParams.get('client_id') || '').trim();
  const redirectUri = (url.searchParams.get('redirect_uri') || '').trim();
  const state = url.searchParams.get('state') || '';
  const codeChallenge = (url.searchParams.get('code_challenge') || '').trim();
  const codeChallengeMethod = (url.searchParams.get('code_challenge_method') || '').trim();
  const scope = (url.searchParams.get('scope') || 'mcp').trim();

  if (responseType !== 'code') {
    return new Response('Unsupported response_type (expected code)', { status: 400 });
  }

  const check = validateClientAndRedirectUri(clientId, redirectUri);
  if (!check.valid) {
    return new Response(check.error || 'Invalid OAuth client or redirect_uri', { status: 400 });
  }

  const cfg = await getMcpConfig();
  const site = locals.siteConfig;
  const siteName = site?.siteName || 'AnyMlog';
  const sealChar = Array.from(site?.sealText || '松')[0] || '松';
  const csrfToken = createOAuthConsentCsrf(clientId, redirectUri);

  return htmlResponse(
    renderOAuthConsentHtml({
      siteName,
      sealChar,
      clientLabel: check.clientLabel,
      redirectUri,
      isAdmin: Boolean(locals.isAdmin),
      csrfToken,
      mcpEnabled: cfg.enabled,
      hiddenFields: {
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: codeChallengeMethod,
        scope,
      },
    })
  );
};

export const POST: APIRoute = async ({ request, locals, clientAddress }) => {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response('Invalid form submission', { status: 400 });
  }

  const getField = (name: string) => String(form.get(name) || '').trim();
  const clientId = getField('client_id');
  const redirectUri = getField('redirect_uri');
  const state = String(form.get('state') || '');
  const codeChallenge = getField('code_challenge');
  const codeChallengeMethod = getField('code_challenge_method');
  const scope = getField('scope') || 'mcp';
  const csrfToken = getField('csrf_token');
  const password = String(form.get('password') || '');

  const check = validateClientAndRedirectUri(clientId, redirectUri);
  if (!check.valid) {
    return new Response(check.error || 'Invalid OAuth client or redirect_uri', { status: 400 });
  }

  const cfg = await getMcpConfig();
  const site = locals.siteConfig;
  const siteName = site?.siteName || 'AnyMlog';
  const sealChar = Array.from(site?.sealText || '松')[0] || '松';

  const rerenderError = (errorMsg: string, status = 400) =>
    htmlResponse(
      renderOAuthConsentHtml({
        siteName,
        sealChar,
        clientLabel: check.clientLabel,
        redirectUri,
        isAdmin: Boolean(locals.isAdmin),
        csrfToken: createOAuthConsentCsrf(clientId, redirectUri),
        mcpEnabled: cfg.enabled,
        errorMsg,
        hiddenFields: {
          client_id: clientId,
          redirect_uri: redirectUri,
          state,
          code_challenge: codeChallenge,
          code_challenge_method: codeChallengeMethod,
          scope,
        },
      }),
      status
    );

  if (!cfg.enabled) {
    return rerenderError('MCP 服务当前已在后台暂停，请先在后台开启。', 403);
  }

  if (!verifyOAuthConsentCsrf(csrfToken, clientId, redirectUri)) {
    return rerenderError('授权表单已过期，请重新点击确认。', 400);
  }

  if (!locals.isAdmin) {
    const ip = getClientIp(request, clientAddress);
    const lockKey = `admin-login:${ip}`;
    const lockStatus = rateLimiter.isLocked(lockKey);
    if (lockStatus.locked) {
      const mins = Math.max(1, Math.ceil(lockStatus.retryAfterSec / 60));
      return rerenderError(`尝试次数过多，请静候约 ${mins} 分钟后再试`, 429);
    }
    if (!password) {
      return rerenderError('请输入后台管理密码', 400);
    }
    const auth = await verifyAdminPassword(password);
    if (!auth.ok) {
      rateLimiter.recordFailure(lockKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);
      return rerenderError('后台管理密码有误，请核对后再试', 401);
    }
    rateLimiter.reset(lockKey);
  }

  const code = issueOAuthAuthorizationCode({
    clientId,
    clientLabel: check.clientLabel,
    redirectUri,
    codeChallenge,
    codeChallengeMethod,
  });

  const target = new URL(redirectUri);
  target.searchParams.set('code', code);
  if (state) {
    target.searchParams.set('state', state);
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: target.toString(),
      'Cache-Control': 'no-store',
    },
  });
};
