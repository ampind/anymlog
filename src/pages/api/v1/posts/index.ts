import type { APIRoute } from 'astro';
import { withHeadlessApiAudit } from '../../../../lib/api/v1-auth';
import { sanitizeV1MediaArray } from '../../../../lib/api/v1-publish';
import { getPublicSiteUrl } from '../../../../lib/env';
import { indexEngine } from '../../../../lib/storage/index-engine';
import { createPostOnDisk } from '../../../../lib/storage/posts-repo';
import type { PostMediaItem } from '../../../../lib/storage/types';

export const GET: APIRoute = async ({ request, url }) => {
  return withHeadlessApiAudit(request, 'GET /api/v1/posts', async () => {
    await indexEngine.ensureReady();
    const q = (url.searchParams.get('q') || '').trim();
    const skill = url.searchParams.get('skill') || 'all';
    const tag = url.searchParams.get('tag') || undefined;
    const visibility = (url.searchParams.get('visibility') || 'all') as 'all' | 'public' | 'private';
    const rawLimit = Number(url.searchParams.get('limit') || '20');
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 20;

    const list = q
      ? await indexEngine.searchPosts(q, { includePrivate: true })
      : await indexEngine.getAllPostsHydrated({
          skill: skill === 'all' ? undefined : skill,
          tag,
          visibility,
          includePrivate: true,
        });

    const sliced = list.slice(0, limit);
    return {
      summary: `检索内容 ${sliced.length} 条`,
      response: Response.json({
        ok: true,
        posts: sliced.map(({ post, interaction }) => ({
          slug: post.slug,
          skill: post.skill,
          visibility: post.visibility,
          title: post.title || null,
          excerpt: post.excerpt || post.plainText.slice(0, 90),
          tags: post.tags,
          related: post.related || [],
          createdAt: post.createdAt,
          mediaCount: post.media.length,
          likes: interaction.likes.length,
          dislikes: interaction.dislikes.length,
          comments: interaction.comments.length,
        })),
      }),
    };
  });
};

export const POST: APIRoute = async ({ request, url }) => {
  return withHeadlessApiAudit(request, 'POST /api/v1/posts', async () => {
    let body: {
      slug?: string;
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
      createdAt?: string;
    };

    try {
      body = await request.json();
    } catch (err) {
      return {
        summary: `JSON 解析失败: ${(err as Error)?.message || ''}`,
        response: Response.json({ ok: false, error: '请求体须为合法 JSON' }, { status: 400 }),
      };
    }

    const markdown = typeof body.markdown === 'string' ? body.markdown.trim() : '';
    let media: PostMediaItem[] | undefined;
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

    if (!markdown && (!media || media.length === 0)) {
      return {
        summary: '空内容拒绝发布',
        response: Response.json({ ok: false, error: '请提供 markdown 正文或 media 素材' }, { status: 400 }),
      };
    }

    await indexEngine.ensureReady();
    const verifiedRelated = Array.isArray(body.related)
      ? indexEngine.verifyExistingSlugs(body.related)
      : undefined;

    const created = await createPostOnDisk({
      slug: body.slug,
      skill: (body.skill || 'moment').trim() || 'moment',
      visibility: body.visibility === 'private' ? 'private' : 'public',
      markdown,
      tags: Array.isArray(body.tags) && body.tags.length > 0 ? body.tags : ['日常'],
      related: verifiedRelated,
      title: body.title,
      excerpt: body.excerpt,
      location: body.location,
      quoteSource: body.quoteSource,
      media,
      createdAt: body.createdAt,
    });

    await indexEngine.rebuildAll();
    const siteBase = getPublicSiteUrl(url);

    return {
      summary: `直发 [${created.skill}] ${created.slug}`,
      response: Response.json(
        {
          ok: true,
          post: {
            slug: created.slug,
            title: created.title,
            skill: created.skill,
            visibility: created.visibility,
            fileName: created.fileName,
            url: `${siteBase}/post/${created.slug}`,
            timelineUrl: `${siteBase}/timeline`,
          },
        },
        { status: 201 }
      ),
    };
  });
};
