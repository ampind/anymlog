import type { APIRoute } from 'astro';
import { withHeadlessApiAudit } from '../../../../lib/api/v1-auth';
import { sanitizeV1MediaArray } from '../../../../lib/api/v1-publish';
import { getPublicSiteUrl } from '../../../../lib/env';
import { indexEngine } from '../../../../lib/storage/index-engine';
import { updatePostOnDisk } from '../../../../lib/storage/posts-repo';
import type { PostMediaItem } from '../../../../lib/storage/types';

export const PATCH: APIRoute = async ({ params, request, url }) => {
  const slug = (params.slug || '').trim();
  return withHeadlessApiAudit(request, `PATCH /api/v1/posts/${slug}`, async () => {
    if (!slug) {
      return {
        summary: '缺少 slug',
        response: Response.json({ ok: false, error: '缺少文章 slug' }, { status: 400 }),
      };
    }

    let body: {
      skill?: string;
      visibility?: 'public' | 'private';
      markdown?: string;
      tags?: string[];
      related?: string[];
      title?: string;
      excerpt?: string;
      location?: string;
      quoteSource?: string;
      media?: PostMediaItem[];
    };

    try {
      body = await request.json();
    } catch (err) {
      return {
        summary: `JSON 解析失败: ${(err as Error)?.message || ''}`,
        response: Response.json({ ok: false, error: '请求体须为合法 JSON' }, { status: 400 }),
      };
    }

    let media: PostMediaItem[] | undefined;
    if (body.media !== undefined) {
      try {
        media = sanitizeV1MediaArray(body.media);
      } catch (err: unknown) {
        return {
          summary: '媒体校验失败',
          response: Response.json(
            { ok: false, error: (err as Error)?.message || '媒体参数无效' },
            { status: 400 }
          ),
        };
      }
    }

    await indexEngine.ensureReady();
    const verifiedRelated = Array.isArray(body.related)
      ? indexEngine.verifyExistingSlugs(body.related, slug)
      : undefined;

    try {
      const updated = await updatePostOnDisk(slug, {
        skill: body.skill,
        visibility: body.visibility,
        markdown: body.markdown,
        tags: body.tags,
        related: verifiedRelated,
        title: body.title,
        excerpt: body.excerpt,
        location: body.location,
        quoteSource: body.quoteSource,
        media,
      });
      await indexEngine.rebuildAll();
      const siteBase = getPublicSiteUrl(url);

      return {
        summary: `修订 ${updated.slug}`,
        response: Response.json({
          ok: true,
          post: {
            slug: updated.slug,
            title: updated.title,
            skill: updated.skill,
            visibility: updated.visibility,
            updatedAt: updated.updatedAt,
            url: `${siteBase}/post/${updated.slug}`,
          },
        }),
      };
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '修订文章失败';
      const status = msg.includes('不存在') ? 404 : 400;
      return {
        summary: `修订失败 ${slug}`,
        response: Response.json({ ok: false, error: msg }, { status }),
      };
    }
  });
};
