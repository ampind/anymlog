import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../../lib/auth/rate-limit';
import { indexEngine } from '../../../../lib/storage/index-engine';
import { toggleReaction } from '../../../../lib/storage/interactions-repo';

export const POST: APIRoute = async ({ params, request, locals, clientAddress }) => {
  const viewer = locals.guestName;
  if (!viewer) {
    return Response.json({ ok: false, error: '未认人鉴权' }, { status: 401 });
  }

  const ip = getClientIp(request, clientAddress);
  const limit = rateLimiter.check(`react:${ip}`, 60, 60_000);
  if (!limit.allowed) {
    return Response.json({ ok: false, error: '操作稍快，请歇息片刻' }, { status: 429 });
  }

  const slug = params.slug || '';
  const postView = await indexEngine.getPostBySlugHydrated(slug, { includePrivate: locals.isAdmin });
  if (!postView) {
    return Response.json({ ok: false, error: '未找到对应内容' }, { status: 404 });
  }

  let body: { reaction?: 'like' | 'dislike' } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '格式有误' }, { status: 400 });
  }

  if (body.reaction !== 'like' && body.reaction !== 'dislike') {
    return Response.json({ ok: false, error: '无效的互动类型' }, { status: 400 });
  }

  const result = await toggleReaction(slug, viewer, body.reaction);
  await indexEngine.rebuildAll();

  return Response.json({
    ok: true,
    ...result,
  });
};
