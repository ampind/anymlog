import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../../lib/auth/rate-limit';
import { MCP_CORS_HEADERS, registerDynamicOAuthClient } from '../../../../lib/mcp/oauth';

export const OPTIONS: APIRoute = () =>
  new Response(null, { status: 204, headers: MCP_CORS_HEADERS });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);
  const limit = rateLimiter.check(`mcp-oauth-reg:${ip}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { error: 'temporarily_unavailable', error_description: '请求过于频繁，请稍后再试' },
      { status: 429, headers: MCP_CORS_HEADERS }
    );
  }

  let body: { client_name?: unknown; redirect_uris?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: 'invalid_client_metadata', error_description: 'JSON 请求体格式有误' },
      { status: 400, headers: MCP_CORS_HEADERS }
    );
  }

  try {
    const registered = registerDynamicOAuthClient(body);
    return Response.json(registered, {
      status: 201,
      headers: {
        ...MCP_CORS_HEADERS,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    return Response.json(
      {
        error: 'invalid_redirect_uri',
        error_description: (err as Error)?.message || '客户端注册参数无效',
      },
      { status: 400, headers: MCP_CORS_HEADERS }
    );
  }
};
