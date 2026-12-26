import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../lib/auth/rate-limit';
import { setAdminCookie } from '../../../lib/auth/session';
import { updateAdminPassword } from '../../../lib/storage/config-repo';

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);
  const lockKey = `admin-reauth:${ip}`;
  const lockStatus = rateLimiter.isLocked(lockKey);
  if (lockStatus.locked) {
    return Response.json(
      { ok: false, error: `尝试次数过多，请静候 ${lockStatus.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json()) as {
      currentPassword?: string;
      newPassword?: string;
    };

    if (!body.currentPassword || !body.newPassword) {
      return Response.json({ ok: false, error: '请填写完整密码' }, { status: 400 });
    }

    const nextSessionVersion = await updateAdminPassword(body.currentPassword, body.newPassword);
    rateLimiter.reset(lockKey);
    // Refresh current browser's admin session immediately while invalidating other devices
    setAdminCookie(cookies, request, nextSessionVersion, true);

    return Response.json({ ok: true });
  } catch (err: unknown) {
    const msg = (err as Error)?.message || '密码更新失败';
    if (msg.includes('当前管理员密码')) {
      rateLimiter.recordFailure(lockKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);
    }
    return Response.json({ ok: false, error: msg }, { status: 400 });
  }
};
