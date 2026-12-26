import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../lib/auth/rate-limit';
import { verifyAdminPassword } from '../../../lib/storage/config-repo';
import {
  getSiteConfig,
  saveSiteConfig,
  validateStudioPath,
} from '../../../lib/storage/site-config-repo';

export const GET: APIRoute = async () => {
  const site = await getSiteConfig();
  return Response.json({
    ok: true,
    studioPath: site.studioPath,
  });
};

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);
  const lockKey = `admin-reauth:${ip}`;
  const lockStatus = rateLimiter.isLocked(lockKey);
  if (lockStatus.locked) {
    return Response.json(
      { ok: false, error: `密码校验过于频繁，请静候 ${lockStatus.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const body = (await request.json()) as {
      currentPassword?: string;
      newPath?: string;
    };

    if (!body.currentPassword) {
      return Response.json({ ok: false, error: '请先输入当前管理员密码以确认修改' }, { status: 400 });
    }

    const verified = await verifyAdminPassword(body.currentPassword);
    if (!verified.ok) {
      rateLimiter.recordFailure(lockKey, 5, 15 * 60 * 1000, 15 * 60 * 1000);
      return Response.json({ ok: false, error: '当前管理员密码不正确' }, { status: 403 });
    }
    rateLimiter.reset(lockKey);

    const check = validateStudioPath(body.newPath);
    if (!check.valid) {
      return Response.json({ ok: false, error: check.error || '后台路径格式不合法' }, { status: 400 });
    }

    const saved = await saveSiteConfig({ studioPath: check.normalized });
    return Response.json({
      ok: true,
      studioPath: saved.studioPath,
      redirectUrl: `${saved.studioPath}?tab=view-studio-path`,
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '更新后台地址失败' },
      { status: 400 }
    );
  }
};
