import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../../lib/auth/rate-limit';
import { setAdminCookie } from '../../../../lib/auth/session';
import { verifyAdminPassword } from '../../../../lib/storage/config-repo';

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);
  const lockKey = `admin-login:${ip}`;
  const lockStatus = rateLimiter.isLocked(lockKey);
  if (lockStatus.locked) {
    const mins = Math.max(1, Math.ceil(lockStatus.retryAfterSec / 60));
    return Response.json(
      { ok: false, error: `尝试次数过多，请静候约 ${mins} 分钟后再试` },
      { status: 429 }
    );
  }

  let body: { password?: string; remember?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '请求格式有误' }, { status: 400 });
  }

  const pwd = typeof body.password === 'string' ? body.password : '';
  if (!pwd) {
    return Response.json({ ok: false, error: '请输入后台管理密码' }, { status: 400 });
  }

  const { ok, sessionVersion } = await verifyAdminPassword(pwd);
  if (!ok) {
    rateLimiter.recordFailure(lockKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);
    return Response.json({ ok: false, error: '密钥有误，请重新核对后再试' }, { status: 401 });
  }

  rateLimiter.reset(lockKey);
  setAdminCookie(cookies, request, sessionVersion, Boolean(body.remember ?? true));

  return Response.json({ ok: true });
};
