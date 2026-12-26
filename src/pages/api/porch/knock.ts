import type { APIRoute } from 'astro';
import { resolveIpRegion } from '../../../lib/auth/ip-geo';
import {
  validateGuestNameHygiene,
  verifyKnockAntiBotGate,
} from '../../../lib/auth/porch-guard';
import { getClientIp, rateLimiter } from '../../../lib/auth/rate-limit';
import {
  isGuestIpBanned,
  normalizeGuestName,
  recordGuestKnock,
} from '../../../lib/storage/config-repo';
import { getAccessControlState } from '../../../lib/storage/access-mode-repo';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = getClientIp(request, clientAddress);

  // 非白名单模式下不接收叩门申请（静默返回，防止脚本污染后台）
  const accessState = await getAccessControlState();
  if (accessState.mode !== 'whitelist') {
    return Response.json({ ok: true });
  }

  // 1. 已封禁 IP：静默假成功丢弃，不写入后台待审列表，不暴露封禁探测信号
  if (await isGuestIpBanned(ip)) {
    return Response.json({ ok: true });
  }

  // 2. 严格限流：同一 IP 每小时最多只能申请叩门 3 次
  const limit = rateLimiter.check(`porch-knock:${ip}`, 3, 60 * 60 * 1000);
  if (!limit.allowed) {
    return Response.json(
      { ok: false, error: '同一网络每小时最多申请三次，请稍候审批，无需反复提交。' },
      { status: 429 }
    );
  }

  let body: {
    name?: string;
    knockToken?: string;
    pow?: string;
    website?: string;
  } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '请求格式有误' }, { status: 400 });
  }

  // 3. 隐形蜜罐命中：静默假成功丢弃
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return Response.json({ ok: true });
  }

  const hygiene = validateGuestNameHygiene(typeof body.name === 'string' ? body.name : '');
  if (!hygiene.valid) {
    return Response.json({ ok: false, error: hygiene.reason || '请输入您的名字' }, { status: 400 });
  }

  // 4. 防脚本综合校验：HMAC 门廊流转票据 + 最短停留时序 + 单次防重放 + 静默 SHA-256 算力证明
  // 未通过校验的自动化裸发包请求直接静默假成功丢弃，后台待应门列表零污染
  const gate = verifyKnockAntiBotGate({
    knockToken: typeof body.knockToken === 'string' ? body.knockToken : undefined,
    powSolution: typeof body.pow === 'string' ? body.pow : undefined,
    clientIp: ip,
    normalizedName: normalizeGuestName(hygiene.cleaned),
  });
  if (!gate.passed) {
    return Response.json({ ok: true });
  }

  // 5. 离线 ip2region 解析地域并落盘待应门记录（自动合并同名与限制同 IP 待审上限）
  const region = await resolveIpRegion(ip);
  await recordGuestKnock(hygiene.cleaned, { ip, region });
  return Response.json({ ok: true });
};
