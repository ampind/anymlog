import type { APIRoute } from 'astro';
import {
  issueKnockTokenFromVisitTicket,
  validateGuestNameHygiene,
} from '../../../lib/auth/porch-guard';
import { getClientIp, rateLimiter } from '../../../lib/auth/rate-limit';
import { setGuestCookie } from '../../../lib/auth/session';
import { getAccessControlState } from '../../../lib/storage/access-mode-repo';
import {
  findWhitelistedFriendRecord,
  isGuestIpBanned,
  normalizeGuestName,
} from '../../../lib/storage/config-repo';
import { getSiteConfig } from '../../../lib/storage/site-config-repo';

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);

  if (await isGuestIpBanned(ip)) {
    return Response.json(
      { ok: false, error: '当前网络访问受限，请稍后再试。' },
      { status: 403 }
    );
  }

  const accessState = await getAccessControlState();
  if (accessState.mode !== 'whitelist') {
    return Response.json(
      { ok: false, error: '站点访问方式已更新，请刷新页面后再试。' },
      { status: 400 }
    );
  }

  // 防字典穷举白名单：单 IP 每 10 分钟最多尝试 12 次认人
  const limit = rateLimiter.check(`porch-verify:${ip}`, 12, 10 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { ok: false, error: `问询过于频繁，请稍候 ${limit.retryAfterSec} 秒再试。` },
      { status: 429 }
    );
  }

  let body: { name?: string; ticket?: string; website?: string } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '请求格式有误' }, { status: 400 });
  }

  // 隐形蜜罐命中：伪装未命中但绝不签发有效 knockToken
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return Response.json({
      ok: true,
      matched: false,
      enteredName: '',
      knockToken: '',
    });
  }

  const hygiene = validateGuestNameHygiene(typeof body.name === 'string' ? body.name : '');
  if (!hygiene.valid) {
    return Response.json({ ok: false, error: hygiene.reason || '请输入您的名字' }, { status: 400 });
  }

  // 禁止通过门廊输入站点主人称呼冒充管理员登录（管理员仅通过后台密码登录）
  const site = await getSiteConfig();
  const normalizedEntered = normalizeGuestName(hygiene.cleaned);
  const blockedOwnerNames = new Set([
    normalizeGuestName(site.ownerName),
    normalizeGuestName(site.siteName),
  ]);
  // 防分布式代理池撞名穷举：全局未命中限流保护
  const globalLock = rateLimiter.isLocked('porch-verify:global-miss');
  if (globalLock.locked) {
    return Response.json(
      { ok: false, error: `问询访客较多，请稍候 ${globalLock.retryAfterSec} 秒再试。` },
      { status: 429 }
    );
  }

  const friendRecord = blockedOwnerNames.has(normalizedEntered)
    ? null
    : await findWhitelistedFriendRecord(hygiene.cleaned);
  if (friendRecord) {
    setGuestCookie(cookies, request, friendRecord.name, friendRecord.addedAt);
    return Response.json({
      ok: true,
      matched: true,
      friendName: friendRecord.name,
    });
  }

  rateLimiter.recordFailure('porch-verify:global-miss', 45, 5 * 60 * 1000, 60 * 1000);

  // 未命中白名单时，仅当携带合法门廊访问票据才签发绑定 IP + 名字 + PoW 随机数的 knockToken
  const issued = issueKnockTokenFromVisitTicket(
    typeof body.ticket === 'string' ? body.ticket : undefined,
    ip,
    normalizeGuestName(hygiene.cleaned)
  );

  return Response.json({
    ok: true,
    matched: false,
    enteredName: hygiene.cleaned,
    knockToken: issued?.knockToken || '',
  });
};
