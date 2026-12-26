import type { APIRoute } from 'astro';
import {
  detectBlockedCrawlerUa,
  verifyOpenPassChallenge,
} from '../../../lib/auth/anti-crawler';
import { getClientIp, rateLimiter } from '../../../lib/auth/rate-limit';
import { setOpenAccessCookie } from '../../../lib/auth/session';
import { getAccessControlState } from '../../../lib/storage/access-mode-repo';
import { banGuestIpAutomated, isGuestIpBanned } from '../../../lib/storage/config-repo';

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);

  if (await isGuestIpBanned(ip)) {
    return Response.json({ ok: false, error: '当前网络访问受限' }, { status: 403 });
  }

  if (detectBlockedCrawlerUa(request.headers.get('user-agent'))) {
    return Response.json({ ok: false, error: '暂不支持自动化采集工具' }, { status: 403 });
  }

  const accessState = await getAccessControlState();
  if (accessState.mode !== 'open') {
    return Response.json({ ok: false, error: '当前未开启敞门开放模式' }, { status: 400 });
  }

  const limit = rateLimiter.check(`open-pass:${ip}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json({ ok: false, error: '请求过频，请稍候再试' }, { status: 429 });
  }

  let body: { ticket?: string; pow?: string; webdriver?: boolean; website?: string } = {};
  try {
    body = await request.json();
  } catch (err) {
    return Response.json({ ok: false, error: `请求格式有误: ${(err as Error).message}` }, { status: 400 });
  }

  const check = verifyOpenPassChallenge({
    ticket: typeof body.ticket === 'string' ? body.ticket : undefined,
    powSolution: typeof body.pow === 'string' ? body.pow : undefined,
    webdriver: body.webdriver === true,
    honeypot: typeof body.website === 'string' ? body.website : undefined,
    clientIp: ip,
  });

  if (!check.passed) {
    if (check.shouldAutoBan) {
      await banGuestIpAutomated({
        ip,
        triggerReason:
          check.reason === 'headless_webdriver' ? 'Headless 特征批量抓取' : '触发门廊隐形蜜罐',
      });
    }
    return Response.json({ ok: false, error: '展卷校验未通过，请刷新页面重试' }, { status: 403 });
  }

  setOpenAccessCookie(cookies, request, ip);
  return Response.json({ ok: true });
};
