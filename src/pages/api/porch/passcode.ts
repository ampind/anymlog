import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../lib/auth/rate-limit';
import { setPasscodeCookie } from '../../../lib/auth/session';
import { getAccessControlState, verifyAccessPasscode } from '../../../lib/storage/access-mode-repo';
import { isGuestIpBanned } from '../../../lib/storage/config-repo';

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);

  if (await isGuestIpBanned(ip)) {
    return Response.json(
      { ok: false, error: '当前网络访问受限，请稍后再试。' },
      { status: 403 }
    );
  }

  const accessState = await getAccessControlState();
  if (accessState.mode !== 'passcode') {
    return Response.json(
      { ok: false, error: '站点访问方式已更新，请刷新页面后再试。' },
      { status: 400 }
    );
  }

  // 防暴力猜解暗号：单 IP 每 10 分钟最多尝试 10 次
  const limit = rateLimiter.check(`porch-passcode:${ip}`, 10, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { ok: false, error: `尝试过于频繁，请稍候 ${limit.retryAfterSec} 秒再试。` },
      { status: 429 }
    );
  }

  let body: { passcode?: string; website?: string } = {};
  try {
    body = await request.json();
  } catch (err) {
    return Response.json({ ok: false, error: `请求格式有误: ${(err as Error).message}` }, { status: 400 });
  }

  // 隐形蜜罐命中：伪装未对上，不泄露真实信息
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return Response.json({
      ok: true,
      matched: false,
      error: '暗号未对上，请核对最新暗号后再试',
    });
  }

  const raw = typeof body.passcode === 'string' ? body.passcode.trim() : '';
  if (!raw) {
    return Response.json({ ok: false, error: '请输入通行暗号' }, { status: 400 });
  }

  const { matched, passcodeVersion } = await verifyAccessPasscode(raw);
  if (!matched) {
    return Response.json({
      ok: true,
      matched: false,
      error: '暗号未对上，请核对最新暗号后再试',
    });
  }

  setPasscodeCookie(cookies, request, passcodeVersion);
  return Response.json({
    ok: true,
    matched: true,
  });
};
