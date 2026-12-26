import type { APIRoute } from 'astro';
import { indexEngine } from '../../../../lib/storage/index-engine';
import { addComment, deleteComment, getPostInteraction } from '../../../../lib/storage/interactions-repo';
import { deletePostOnDisk, updatePostOnDisk } from '../../../../lib/storage/posts-repo';
import { deletePublishedSessionsForSlug } from '../../../../lib/storage/draft-sessions-repo';
import { getSiteConfig } from '../../../../lib/storage/site-config-repo';

export const GET: APIRoute = async ({ params }) => {
  const slug = params.slug || '';
  const item = await indexEngine.getPostBySlugHydrated(slug, { includePrivate: true });
  if (!item) {
    return Response.json({ ok: false, error: '未找到该条目' }, { status: 404 });
  }
  return Response.json({
    ok: true,
    post: item.post,
    skillDef: item.skillDef,
    interaction: item.interaction,
  });
};

export const PUT: APIRoute = async ({ params, request }) => {
  const slug = params.slug || '';
  try {
    const body = await request.json();
    const updated = await updatePostOnDisk(slug, body);
    await indexEngine.rebuildAll();
    return Response.json({ ok: true, post: updated });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '更新失败' },
      { status: 400 }
    );
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const slug = params.slug || '';
  const deleted = await deletePostOnDisk(slug);
  if (!deleted) {
    return Response.json({ ok: false, error: '未找到该条目' }, { status: 404 });
  }
  await deletePublishedSessionsForSlug(slug);
  await indexEngine.rebuildAll();
  return Response.json({ ok: true });
};

/**
 * POST /api/studio/posts/[slug] -> Admin Comment Management (reply as 松先生 or delete a comment)
 */
export const POST: APIRoute = async ({ params, request }) => {
  const slug = params.slug || '';
  try {
    const body = (await request.json()) as {
      action?: 'reply' | 'delete_comment';
      content?: string;
      parentId?: string | null;
      replyTo?: string;
      commentId?: string;
    };

    if (body.action === 'delete_comment' && body.commentId) {
      const updated = await deleteComment(slug, body.commentId);
      await indexEngine.rebuildAll();
      return Response.json({ ok: true, interaction: updated });
    }

    if (body.action === 'reply' && body.content?.trim()) {
      const site = await getSiteConfig();
      await addComment(slug, {
        author: site.ownerName,
        isAdmin: true,
        parentId: body.parentId || null,
        replyTo: body.replyTo || null,
        content: body.content.trim(),
      });
      await indexEngine.rebuildAll();
      const updated = await getPostInteraction(slug);
      return Response.json({ ok: true, interaction: updated });
    }

    return Response.json({ ok: false, error: '未知操作' }, { status: 400 });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '留言操作失败' },
      { status: 400 }
    );
  }
};
