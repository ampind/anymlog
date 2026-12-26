import type { APIRoute } from 'astro';
import { getClientIp, rateLimiter } from '../../../../lib/auth/rate-limit';
import { formatCommentTime } from '../../../../lib/markdown';
import { indexEngine } from '../../../../lib/storage/index-engine';
import { addComment, deleteComment } from '../../../../lib/storage/interactions-repo';

export const POST: APIRoute = async ({ params, request, locals, clientAddress }) => {
  const viewer = locals.guestName || (locals.isAdmin ? locals.siteConfig?.ownerName || 'AnyMlog' : '');
  if (!viewer) {
    return Response.json({ ok: false, error: '未认人鉴权' }, { status: 401 });
  }
  if (!locals.canComment) {
    return Response.json(
      { ok: false, error: '当前阅览模式下仅开放共鸣，暂不接收新留言' },
      { status: 403 }
    );
  }

  const ip = getClientIp(request, clientAddress);
  const limit = rateLimiter.check(`comment:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    return Response.json({ ok: false, error: '留言稍频，请稍候再试' }, { status: 429 });
  }

  const slug = params.slug || '';
  const postView = await indexEngine.getPostBySlugHydrated(slug, { includePrivate: locals.isAdmin });
  if (!postView) {
    return Response.json({ ok: false, error: '未找到对应内容' }, { status: 404 });
  }

  let body: { content?: string; parentId?: string | null; replyTo?: string | null } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '格式有误' }, { status: 400 });
  }

  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) {
    return Response.json({ ok: false, error: '留言内容不能为空' }, { status: 400 });
  }

  const { comment, totalComments } = await addComment(slug, {
    author: viewer,
    content,
    isAdmin: Boolean(locals.isAdmin),
    parentId: typeof body.parentId === 'string' ? body.parentId : null,
    replyTo: typeof body.replyTo === 'string' ? body.replyTo : null,
  });
  await indexEngine.rebuildAll();

  return Response.json({
    ok: true,
    comment: {
      ...comment,
      displayTime: formatCommentTime(comment.createdAt),
    },
    totalComments,
  });
};

export const DELETE: APIRoute = async ({ params, url, locals }) => {
  if (!locals.isAdmin) {
    return Response.json({ ok: false, error: '仅管理员可删除留言' }, { status: 403 });
  }
  const slug = params.slug || '';
  const commentId = (url.searchParams.get('commentId') || '').trim();
  if (!slug || !commentId) {
    return Response.json({ ok: false, error: '缺少必要参数' }, { status: 400 });
  }
  const updated = await deleteComment(slug, commentId);
  await indexEngine.rebuildAll();
  return Response.json({ ok: true, totalComments: updated.comments.length });
};
