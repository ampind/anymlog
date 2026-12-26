import crypto from 'node:crypto';
import { getPublicSiteUrl } from '../env';
export { renderOAuthConsentHtml } from './oauth-consent-view';
import {
  constantTimeEqualHex,
  decryptSecret,
  sha256Hex,
  signHmacToken,
  verifyHmacToken,
} from '../storage/crypto';
import {
  createMcpToken,
  getMcpAdminView,
  getMcpConfig,
  verifyMcpBearerToken,
} from '../storage/config-repo';

const AUTH_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const REFRESH_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 365 days
const CSRF_TTL_MS = 30 * 60 * 1000; // 30 minutes

const consumedAuthCodeNonces = new Set<string>();
const MAX_CONSUMED_CODES = 2048;

function rememberConsumedCode(nonce: string): void {
  if (consumedAuthCodeNonces.size >= MAX_CONSUMED_CODES) {
    const oldest = consumedAuthCodeNonces.values().next().value;
    if (oldest) consumedAuthCodeNonces.delete(oldest);
  }
  consumedAuthCodeNonces.add(nonce);
}

export const MCP_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, HEAD, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, WWW-Authenticate',
};

/**
 * Resolves the externally visible origin (`https://blog.example.com`, `https://www.example.com`,
 * or `http://127.0.0.1:4489` in local tests) so RFC 9728 / RFC 8414 metadata matches the exact client URL.
 */
export function resolveMcpPublicOrigin(request: Request, fallbackUrl: URL): string {
  const rawHost = (
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    fallbackUrl.host ||
    ''
  )
    .split(',')[0]
    .trim();

  if (!rawHost || !/^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost)) {
    return getPublicSiteUrl(fallbackUrl);
  }

  const isLocalHost =
    rawHost.startsWith('127.0.0.1') ||
    rawHost.startsWith('localhost') ||
    rawHost.startsWith('[::1]');

  const fwdProto = (request.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const cfVisitor = request.headers.get('cf-visitor') || '';
  let proto = 'https';
  if (isLocalHost) {
    proto = fwdProto === 'https' || fallbackUrl.protocol === 'https:' ? 'https' : 'http';
  } else if (fwdProto === 'http' && !cfVisitor.includes('"https"') && !process.env.PUBLIC_SITE_URL?.startsWith('https://')) {
    proto = 'http';
  }

  return `${proto}://${rawHost}`;
}

export function isAllowedOAuthRedirectUri(rawUri: string): boolean {
  if (!rawUri || typeof rawUri !== 'string' || rawUri.length > 1024) return false;
  try {
    const u = new URL(rawUri);
    if (u.hash) return false;
    if (u.protocol === 'https:') return true;
    if (
      u.protocol === 'http:' &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function buildProtectedResourceMetadata(origin: string, siteName = 'anymlog') {
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ['header'],
    scopes_supported: ['mcp'],
    resource_name: `${siteName} · Remote MCP`,
  };
}

export function buildAuthorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/api/mcp/oauth/authorize`,
    token_endpoint: `${origin}/api/mcp/oauth/token`,
    registration_endpoint: `${origin}/api/mcp/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'none'],
    code_challenge_methods_supported: ['S256', 'plain'],
    scopes_supported: ['mcp'],
  };
}

export function handleMcpWellKnownRequest(
  request: Request,
  url: URL,
  siteName = 'anymlog'
): Response | null {
  const { pathname } = url;
  const isPrm =
    pathname === '/.well-known/oauth-protected-resource' ||
    pathname.startsWith('/.well-known/oauth-protected-resource/');
  const isAs =
    pathname === '/.well-known/oauth-authorization-server' ||
    pathname.startsWith('/.well-known/oauth-authorization-server/') ||
    pathname === '/.well-known/openid-configuration';

  if (!isPrm && !isAs) return null;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
  }

  const origin = resolveMcpPublicOrigin(request, url);
  const body = isPrm
    ? buildProtectedResourceMetadata(origin, siteName)
    : buildAuthorizationServerMetadata(origin);

  return Response.json(body, {
    status: 200,
    headers: {
      ...MCP_CORS_HEADERS,
      'Cache-Control': 'no-store',
    },
  });
}

interface DynamicClientPayload extends Record<string, unknown> {
  kind: 'mcp_oauth_client';
  name: string;
  uris: string[];
  iat: number;
}

export function registerDynamicOAuthClient(input: {
  client_name?: unknown;
  redirect_uris?: unknown;
}): {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: string;
  client_id_issued_at: number;
} {
  const rawUris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
  const validUris = rawUris
    .filter((u): u is string => typeof u === 'string' && isAllowedOAuthRedirectUri(u.trim()))
    .map((u) => u.trim())
    .slice(0, 10);

  if (validUris.length === 0) {
    throw new Error('redirect_uris 必须包含至少一个合法的 HTTPS（或 localhost）回调地址');
  }

  const clientName =
    typeof input.client_name === 'string' && input.client_name.trim()
      ? input.client_name.trim().slice(0, 40)
      : 'Web MCP Client';

  const now = Date.now();
  const signed = signHmacToken(
    {
      kind: 'mcp_oauth_client',
      name: clientName,
      uris: validUris,
      iat: now,
    } satisfies DynamicClientPayload,
    'admin'
  );

  return {
    client_id: `mcp_cid_${signed}`,
    client_name: clientName,
    redirect_uris: validUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    client_id_issued_at: Math.floor(now / 1000),
  };
}

export function validateClientAndRedirectUri(
  clientId: string,
  redirectUri: string
): { valid: boolean; clientLabel: string; error?: string } {
  if (!clientId || clientId.length > 2048) {
    return { valid: false, clientLabel: '', error: '缺少有效的 client_id' };
  }
  if (!isAllowedOAuthRedirectUri(redirectUri)) {
    return { valid: false, clientLabel: '', error: 'redirect_uri 必须为合法的 HTTPS 回调地址' };
  }

  if (clientId.startsWith('mcp_cid_')) {
    const raw = clientId.slice('mcp_cid_'.length);
    const parsed = verifyHmacToken<DynamicClientPayload>(raw, 'admin');
    if (!parsed || parsed.kind !== 'mcp_oauth_client' || !Array.isArray(parsed.uris)) {
      return { valid: false, clientLabel: '', error: '无效的动态注册 client_id' };
    }
    if (!parsed.uris.includes(redirectUri)) {
      return { valid: false, clientLabel: '', error: 'redirect_uri 与注册时的回调地址不匹配' };
    }
    return { valid: true, clientLabel: parsed.name || 'Web MCP Client' };
  }

  // Pre-configured client_id entered manually in Gemini / Claude UI
  return { valid: true, clientLabel: clientId.slice(0, 40) };
}

interface ConsentCsrfPayload extends Record<string, unknown> {
  kind: 'mcp_oauth_csrf';
  clientId: string;
  redirectUri: string;
  exp: number;
}

export function createOAuthConsentCsrf(clientId: string, redirectUri: string): string {
  return signHmacToken(
    {
      kind: 'mcp_oauth_csrf',
      clientId,
      redirectUri,
      exp: Date.now() + CSRF_TTL_MS,
    } satisfies ConsentCsrfPayload,
    'admin'
  );
}

export function verifyOAuthConsentCsrf(
  token: string,
  clientId: string,
  redirectUri: string
): boolean {
  const parsed = verifyHmacToken<ConsentCsrfPayload>(token, 'admin');
  if (!parsed || parsed.kind !== 'mcp_oauth_csrf') return false;
  if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return false;
  return parsed.clientId === clientId && parsed.redirectUri === redirectUri;
}

interface AuthCodePayload extends Record<string, unknown> {
  kind: 'mcp_oauth_code';
  clientId: string;
  clientLabel: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256' | 'plain' | '';
  nonce: string;
  exp: number;
}

export function issueOAuthAuthorizationCode(params: {
  clientId: string;
  clientLabel: string;
  redirectUri: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
}): string {
  const method =
    params.codeChallengeMethod === 'plain'
      ? 'plain'
      : params.codeChallenge
        ? 'S256'
        : '';
  return signHmacToken(
    {
      kind: 'mcp_oauth_code',
      clientId: params.clientId,
      clientLabel: params.clientLabel,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge || '',
      codeChallengeMethod: method,
      nonce: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + AUTH_CODE_TTL_MS,
    } satisfies AuthCodePayload,
    'admin'
  );
}

interface RefreshTokenPayload extends Record<string, unknown> {
  kind: 'mcp_oauth_refresh';
  tokenId: string;
  clientId: string;
  exp: number;
}

function verifyPkceVerifier(
  verifier: string,
  challenge: string,
  method: 'S256' | 'plain'
): boolean {
  if (!verifier || verifier.length < 8 || verifier.length > 256) return false;
  const computed =
    method === 'plain'
      ? verifier
      : crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
  const a = Buffer.from(computed, 'utf-8');
  const b = Buffer.from(challenge, 'utf-8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function parseBasicClientCredentials(
  authHeader: string | null
): { clientId?: string; clientSecret?: string } {
  if (!authHeader || !/^Basic\s+/i.test(authHeader)) return {};
  try {
    const b64 = authHeader.replace(/^Basic\s+/i, '').trim();
    const decoded = Buffer.from(b64, 'base64').toString('utf-8');
    const colon = decoded.indexOf(':');
    if (colon < 0) return {};
    return {
      clientId: decodeURIComponent(decoded.slice(0, colon)),
      clientSecret: decodeURIComponent(decoded.slice(colon + 1)),
    };
  } catch {
    return {};
  }
}

export async function exchangeOAuthToken(params: {
  grantType: string;
  code?: string;
  redirectUri?: string;
  clientId?: string;
  clientSecret?: string;
  codeVerifier?: string;
  refreshToken?: string;
}): Promise<
  | {
      ok: true;
      access_token: string;
      token_type: 'Bearer';
      expires_in: number;
      refresh_token: string;
      scope: string;
    }
  | { ok: false; status: number; error: string; error_description: string }
> {
  const cfg = await getMcpConfig();
  if (!cfg.enabled) {
    return {
      ok: false,
      status: 403,
      error: 'access_denied',
      error_description: 'MCP 服务当前已在后台暂停',
    };
  }

  if (params.grantType === 'authorization_code') {
    const parsed = verifyHmacToken<AuthCodePayload>(params.code, 'admin');
    if (!parsed || parsed.kind !== 'mcp_oauth_code') {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: '授权码无效' };
    }
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: '授权码已过期' };
    }
    if (!parsed.nonce || consumedAuthCodeNonces.has(parsed.nonce)) {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: '授权码已被使用' };
    }
    if (params.clientId && params.clientId !== parsed.clientId) {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: 'client_id 不匹配' };
    }
    if (params.redirectUri && params.redirectUri !== parsed.redirectUri) {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: 'redirect_uri 不匹配' };
    }

    if (parsed.codeChallenge) {
      const method = parsed.codeChallengeMethod === 'plain' ? 'plain' : 'S256';
      if (!verifyPkceVerifier(params.codeVerifier || '', parsed.codeChallenge, method)) {
        return { ok: false, status: 400, error: 'invalid_grant', error_description: 'PKCE code_verifier 校验失败' };
      }
    } else if (!params.clientSecret) {
      return {
        ok: false,
        status: 400,
        error: 'invalid_request',
        error_description: '公开客户端必须提供 PKCE code_challenge 或有效 client_secret',
      };
    }

    let accessToken = '';
    let tokenId = '';

    if (params.clientSecret) {
      const check = await verifyMcpBearerToken(`Bearer ${params.clientSecret.trim()}`);
      if (!check.valid || !check.tokenId) {
        return {
          ok: false,
          status: 401,
          error: 'invalid_client',
          error_description: '客户端密钥无效（请填入后台签发的 mcp_sk_ 访问令牌，或留空使用免密 PKCE）',
        };
      }
      accessToken = params.clientSecret.trim();
      tokenId = check.tokenId;
    } else {
      rememberConsumedCode(parsed.nonce);
      const displayClient = `${parsed.clientLabel || 'Gemini'} (OAuth)`.slice(0, 32);
      const view = await getMcpAdminView();
      const existing = view.tokens.find((t) => t.clientName === displayClient && t.plainToken);
      if (existing) {
        accessToken = existing.plainToken;
        tokenId = existing.id;
      } else {
        const created = await createMcpToken(displayClient);
        accessToken = created.token;
        tokenId = created.id;
      }
    }

    rememberConsumedCode(parsed.nonce);

    const refreshToken = signHmacToken(
      {
        kind: 'mcp_oauth_refresh',
        tokenId,
        clientId: parsed.clientId,
        exp: Date.now() + REFRESH_TOKEN_TTL_MS,
      } satisfies RefreshTokenPayload,
      'admin'
    );

    return {
      ok: true,
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 30 * 24 * 3600,
      refresh_token: refreshToken,
      scope: 'mcp',
    };
  }

  if (params.grantType === 'refresh_token') {
    const parsed = verifyHmacToken<RefreshTokenPayload>(params.refreshToken, 'admin');
    if (!parsed || parsed.kind !== 'mcp_oauth_refresh') {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: 'refresh_token 无效' };
    }
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: 'refresh_token 已过期' };
    }
    if (params.clientId && params.clientId !== parsed.clientId) {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: 'client_id 不匹配' };
    }

    const tokRecord = cfg.tokens.find((t) => t.id === parsed.tokenId);
    const plain = tokRecord ? decryptSecret(tokRecord.encryptedToken) : '';
    if (!tokRecord || !plain || !constantTimeEqualHex(tokRecord.tokenHash, sha256Hex(plain))) {
      return { ok: false, status: 400, error: 'invalid_grant', error_description: '该令牌已在后台吊销' };
    }

    return {
      ok: true,
      access_token: plain,
      token_type: 'Bearer',
      expires_in: 30 * 24 * 3600,
      refresh_token: params.refreshToken!,
      scope: 'mcp',
    };
  }

  return {
    ok: false,
    status: 400,
    error: 'unsupported_grant_type',
    error_description: '仅支持 authorization_code 与 refresh_token',
  };
}
