import { getClientIp, rateLimiter } from '../auth/rate-limit';
import { handleMcpHttpRequest } from './server';
import { MCP_CORS_HEADERS, resolveMcpPublicOrigin } from './oauth';
import { getMcpConfig, verifyMcpBearerToken } from '../storage/config-repo';

function withMcpCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(MCP_CORS_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Normalizes Accept header for POST JSON-RPC calls so cloud MCP connectors
// (such as Google Gemini Web) that send Accept: application/json or wildcard
// without text/event-stream do not get rejected with HTTP 406 by MCP SDK.
function normalizeMcpPostRequest(request: Request): Request {
  if (request.method !== 'POST') return request;
  const accept = request.headers.get('accept') || '';
  if (accept.includes('application/json') && accept.includes('text/event-stream')) {
    return request;
  }
  const headers = new Headers(request.headers);
  headers.set('Accept', 'application/json, text/event-stream');
  return new Request(request, { headers });
}

export async function dispatchMcpEndpoint(
  request: Request,
  url: URL,
  pathToken?: string
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: MCP_CORS_HEADERS });
  }

  const origin = resolveMcpPublicOrigin(request, url);
  const resourceMetadataUrl = `${origin}/.well-known/oauth-protected-resource/api/mcp`;

  // Support 3 credential transports:
  // 1) Standard `Authorization: Bearer <token>` header (Desktop IDEs & OAuth 2.1 token)
  // 2) Path token `/api/mcp/<token>` (Zero-OAuth 1-line URL for Web Gemini / Claude)
  // 3) Query token `/api/mcp?token=<token>`
  const headerAuth = request.headers.get('authorization');
  const candidateAuth =
    headerAuth && headerAuth.trim()
      ? headerAuth.trim()
      : pathToken && pathToken.trim()
        ? `Bearer ${pathToken.trim()}`
        : url.searchParams.get('token')?.trim()
          ? `Bearer ${url.searchParams.get('token')!.trim()}`
          : null;

  const cfg = await getMcpConfig();
  if (!cfg.enabled) {
    return withMcpCors(
      Response.json(
        {
          jsonrpc: '2.0',
          error: { code: -32001, message: 'MCP 服务当前已在后台暂停' },
          id: null,
        },
        {
          status: 403,
          headers: { 'WWW-Authenticate': 'Bearer realm="mr-song-studio"' },
        }
      )
    );
  }

  const clientIp = getClientIp(request);
  const mcpLockKey = `mcp-auth-fail:${clientIp}`;
  const mcpLock = rateLimiter.isLocked(mcpLockKey);
  if (mcpLock.locked) {
    return withMcpCors(
      Response.json(
        {
          jsonrpc: '2.0',
          error: {
            code: -32001,
            message: `MCP 鉴权失败次数过多，请 ${mcpLock.retryAfterSec} 秒后再试`,
          },
          id: null,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(mcpLock.retryAfterSec) },
        }
      )
    );
  }

  const auth = await verifyMcpBearerToken(candidateAuth);
  if (!auth.valid) {
    rateLimiter.recordFailure(mcpLockKey, 20, 15 * 60 * 1000, 15 * 60 * 1000);
    return withMcpCors(
      Response.json(
        {
          jsonrpc: '2.0',
          error: {
            code: -32001,
            message: auth.reason || 'Unauthorized MCP request',
          },
          id: null,
        },
        {
          status: 401,
          headers: {
            'WWW-Authenticate': `Bearer realm="mr-song-studio", resource_metadata="${resourceMetadataUrl}"`,
          },
        }
      )
    );
  }
  rateLimiter.reset(mcpLockKey);

  // Respond cleanly to HEAD reachability probes sent by Google Gemini Web connector
  if (request.method === 'HEAD') {
    return withMcpCors(
      new Response(null, {
        status: 200,
        headers: {
          Allow: 'GET, POST, DELETE, HEAD, OPTIONS',
          'Content-Type': 'application/json; charset=utf-8',
        },
      })
    );
  }

  // Per MCP Streamable HTTP spec, return 405 on plain GET probes lacking `Accept: text/event-stream`
  if (request.method === 'GET' && !(request.headers.get('accept') || '').includes('text/event-stream')) {
    return withMcpCors(
      new Response(null, {
        status: 405,
        headers: { Allow: 'POST, GET, DELETE, HEAD, OPTIONS' },
      })
    );
  }

  const normalizedReq = normalizeMcpPostRequest(request);
  const response = await handleMcpHttpRequest(normalizedReq, {
    clientName: auth.clientName || 'ExternalAgent',
    tokenId: auth.tokenId,
    requestUrl: url,
  });
  return withMcpCors(response);
}
