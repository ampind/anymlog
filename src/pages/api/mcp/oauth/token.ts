import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../../lib/auth/rate-limit';
import {
  exchangeOAuthToken,
  MCP_CORS_HEADERS,
  parseBasicClientCredentials,
} from '../../../../lib/mcp/oauth';

export const OPTIONS: APIRoute = () =>
  new Response(null, { status: 204, headers: MCP_CORS_HEADERS });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);
  const limit = rateLimiter.check(`mcp-oauth-token:${ip}`, 60, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { error: 'temporarily_unavailable', error_description: '请求过于频繁，请稍后再试' },
      { status: 429, headers: MCP_CORS_HEADERS }
    );
  }

  const ct = (request.headers.get('content-type') || '').toLowerCase();
  const fields: Record<string, string> = {};

  try {
    if (ct.includes('application/json')) {
      const parsed = (await request.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsed || {})) {
        if (typeof v === 'string') fields[k] = v;
      }
    } else {
      const raw = await request.text();
      const sp = new URLSearchParams(raw);
      for (const [k, v] of sp.entries()) {
        fields[k] = v;
      }
    }
  } catch {
    return Response.json(
      { error: 'invalid_request', error_description: '请求参数解析失败' },
      { status: 400, headers: MCP_CORS_HEADERS }
    );
  }

  const basic = parseBasicClientCredentials(request.headers.get('authorization'));
  const clientId = fields.client_id || basic.clientId;
  const clientSecret = fields.client_secret || basic.clientSecret;

  const result = await exchangeOAuthToken({
    grantType: (fields.grant_type || '').trim(),
    code: fields.code,
    redirectUri: fields.redirect_uri,
    clientId,
    clientSecret,
    codeVerifier: fields.code_verifier,
    refreshToken: fields.refresh_token,
  });

  if (!result.ok) {
    return Response.json(
      { error: result.error, error_description: result.error_description },
      {
        status: result.status,
        headers: {
          ...MCP_CORS_HEADERS,
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  return Response.json(
    {
      access_token: result.access_token,
      token_type: result.token_type,
      expires_in: result.expires_in,
      refresh_token: result.refresh_token,
      scope: result.scope,
    },
    {
      status: 200,
      headers: {
        ...MCP_CORS_HEADERS,
        'Cache-Control': 'no-store',
      },
    }
  );
};
