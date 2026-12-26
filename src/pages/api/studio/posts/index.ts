import type { APIRoute } from 'astro';
import { indexEngine } from '../../../../lib/storage/index-engine';
import { getDraftSession, markDraftSessionPublished, pruneExpiredPublishedSessions } from '../../../../lib/storage/draft-sessions-repo';
import { maybeExtractStyleSuggestions } from '../../../../lib/agent/style-memory';
import { enrichLinkCardsForMarkdown } from '../../../../lib/link-preview';
import {
  createOrSaveRawMarkdownPost,
  createPostOnDisk,
  updatePostOnDisk,
} from '../../../../lib/storage/posts-repo';
import type { PostMediaItem } from '../../../../lib/storage/types';

export const GET: APIRoute = async ({ url }) => {
  const skill = url.searchParams.get('skill') || 'all';
  const visibility = (url.searchParams.get('visibility') || 'all') as 'all' | 'public' | 'private';
  const q = (url.searchParams.get('q') || '').trim();
  const list = q
    ? await indexEngine.searchPosts(q, { includePrivate: true })
    : await indexEngine.getAllPostsHydrated({ skill, visibility, includePrivate: true });

  return Response.json({
    ok: true,
    posts: list.map(({ post, skillDef, interaction }) => ({
      slug: post.slug,
      skill: post.skill,
      skillName: skillDef.name,
      visibility: post.visibility,
      createdAt: post.createdAt,
      tags: post.tags,
      related: post.related || [],
      title: post.title || '',
      excerpt: post.excerpt || post.plainText.slice(0, 90),
      mediaCount: post.media.length,
      media: post.media,
      markdown: post.markdown,
      rawFileContent: post.rawFileContent,
      likesCount: interaction.likes.length,
      dislikesCount: interaction.dislikes.length,
      commentsCount: interaction.comments.length,
      comments: interaction.comments,
    })),
  });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      sessionId?: string;
      isUpdate?: boolean;
      rawMarkdownFile?: string;
      skill?: string;
      visibility?: 'public' | 'private';
      markdown?: string;
      tags?: string[];
      title?: string;
      excerpt?: string;
      location?: string;
      quoteSource?: string;
      media?: PostMediaItem[];
    };

    const created = body.rawMarkdownFile?.trim()
      ? await createOrSaveRawMarkdownPost(body.rawMarkdownFile, {
          allowUpdate: Boolean(body.isUpdate),
        })
      : await createPostOnDisk({
          skill: body.skill || 'moment',
          visibility: body.visibility,
          markdown: body.markdown || '',
          tags: body.tags || ['日常'],
          title: body.title,
          excerpt: body.excerpt,
          location: body.location,
          quoteSource: body.quoteSource,
          media: body.media,
        });

    await indexEngine.rebuildAll();
    const postPayload = {
      slug: created.slug,
      title: created.title,
      skill: created.skill,
      visibility: created.visibility,
      url: `/post/${created.slug}`,
    };

    let publishedMessage = null;
    if (body.sessionId?.trim()) {
      const sid = body.sessionId.trim();
      let prevSession = null;
      try {
        prevSession = await getDraftSession(sid);
      } catch (err) {
        void err;
      }
      const marked = await markDraftSessionPublished(sid, {
        slug: created.slug,
        url: postPayload.url,
        title: created.title,
        visibility: created.visibility,
        isUpdate: Boolean(body.isUpdate),
        publishedAt: new Date().toISOString(),
      });
      publishedMessage = marked.receiptMessage;
      const v1Md = prevSession?.initialAiMarkdown || prevSession?.drafts?.v1?.markdown;
      if (v1Md && created.markdown) {
        void maybeExtractStyleSuggestions({
          v1Markdown: v1Md,
          finalMarkdown: created.markdown,
          postSlug: created.slug,
        });
      }
      void pruneExpiredPublishedSessions().catch((err) => {
        console.warn('[draft-gc] prune expired published sessions skipped:', (err as Error)?.message || err);
      });
    }

    // Background OG link preview localization (never blocks publish response)
    if (created.markdown && (!created.linkCards || created.linkCards.length === 0)) {
      void (async () => {
        const cards = await enrichLinkCardsForMarkdown(created.markdown);
        if (cards.length > 0) {
          await updatePostOnDisk(created.slug, { linkCards: cards });
          await indexEngine.rebuildAll();
        }
      })().catch((err) => {
        console.warn('[link-preview] post-publish enrich skipped:', (err as Error)?.message || err);
      });
    }

    return Response.json({
      ok: true,
      post: postPayload,
      publishedMessage,
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '发布失败，请稍后重试' },
      { status: 400 }
    );
  }
};
