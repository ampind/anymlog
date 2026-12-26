import { getClientIp, rateLimiter } from '../auth/rate-limit';
import {
  recordHeadlessApiCallLog,
  verifyHeadlessApiBearerToken,
} from '../storage/headless-api-repo';

export interface HeadlessApiCaller {
  clientName: string;
  tokenId: string;
}

export interface HeadlessApiAuthResult {
  ok: true;
  caller: HeadlessApiCaller;
}

export interface HeadlessApiAuthFailure {
  ok: false;
  response: Response;
}

export async function authenticateHeadlessApiRequest(
  request: Request
): Promise<HeadlessApiAuthResult | HeadlessApiAuthFailure> {
  const clientIp = getClientIp(request);
  const lockKey = `v1-auth-fail:${clientIp}`;
  const lock = rateLimiter.isLocked(lockKey);
  if (lock.locked) {
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: `鉴权失败次数过多，请 ${lock.retryAfterSec} 秒后再试` },
        { status: 429, headers: { 'Retry-After': String(lock.retryAfterSec) } }
      ),
    };
  }

  const verified = await verifyHeadlessApiBearerToken(request.headers.get('authorization'));
  if (!verified.valid || !verified.clientName || !verified.tokenId) {
    if ((verified.statusCode || 401) === 401) {
      rateLimiter.recordFailure(lockKey, 20, 15 * 60 * 1000, 15 * 60 * 1000);
    }
    return {
      ok: false,
      response: Response.json(
        { ok: false, error: verified.reason || 'Headless API 鉴权失败' },
        {
          status: verified.statusCode || 401,
          headers:
            verified.statusCode === 401
              ? { 'WWW-Authenticate': 'Bearer realm="mr-song-headless-api"' }
              : undefined,
        }
      ),
    };
  }
  rateLimiter.reset(lockKey);
  return {
    ok: true,
    caller: {
      clientName: verified.clientName,
      tokenId: verified.tokenId,
    },
  };
}

export async function withHeadlessApiAudit(
  request: Request,
  endpoint: string,
  handler: (caller: HeadlessApiCaller) => Promise<{ response: Response; summary: string }>
): Promise<Response> {
  const auth = await authenticateHeadlessApiRequest(request);
  if (!auth.ok) {
    return auth.response;
  }
  const startedAt = Date.now();
  try {
    const { response, summary } = await handler(auth.caller);
    await recordHeadlessApiCallLog({
      tokenId: auth.caller.tokenId,
      clientName: auth.caller.clientName,
      endpoint,
      status: response.ok ? 'ok' : 'error',
      durationMs: Date.now() - startedAt,
      summary,
    });
    return response;
  } catch (err: unknown) {
    const message = (err as Error)?.message || 'Headless API 执行异常';
    await recordHeadlessApiCallLog({
      tokenId: auth.caller.tokenId,
      clientName: auth.caller.clientName,
      endpoint,
      status: 'error',
      durationMs: Date.now() - startedAt,
      summary: message.slice(0, 120),
    });
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
