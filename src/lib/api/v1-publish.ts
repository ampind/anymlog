import { getPublicSiteUrl } from '../env';
import { markDraftSessionPublished } from '../storage/draft-sessions-repo';
import { indexEngine } from '../storage/index-engine';
import { createOrSaveRawMarkdownPost, createPostOnDisk } from '../storage/posts-repo';
import type { DraftVersion, PostMediaItem } from '../storage/types';

export interface PublishedPostPayload {
  slug: string;
  title?: string;
  skill: string;
  visibility: 'public' | 'private';
  url: string;
  timelineUrl: string;
}

export function isSafeMediaSrc(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  return trimmed.startsWith('/media/') || /^https?:\/\//i.test(trimmed);
}

export function sanitizeV1MediaArray(raw: unknown): PostMediaItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: PostMediaItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isSafeMediaSrc(obj.src)) {
      throw new Error('媒体地址必须为站内 /media/ 路径或合法 http(s) 链接');
    }
    if (obj.poster !== undefined && !isSafeMediaSrc(obj.poster)) {
      throw new Error('封面地址必须为站内 /media/ 路径或合法 http(s) 链接');
    }
    const type = obj.type;
    if (type !== 'image' && type !== 'audio' && type !== 'video' && type !== 'file') {
      throw new Error(`不支持的媒体类型：${String(type)}`);
    }
    result.push(obj as unknown as PostMediaItem);
  }
  return result;
}

export async function publishDraftVersionToDisk(params: {
  sessionId: string;
  draft: DraftVersion;
  requestUrl: URL;
  visibilityOverride?: 'public' | 'private';
  editingSlug?: string | null;
}): Promise<PublishedPostPayload> {
  const effectiveVisibility = params.visibilityOverride || params.draft.visibility || 'public';
  const isUpdate = Boolean(params.editingSlug);

  let created;
  if (params.draft.rawMarkdownFile?.trim() && !params.visibilityOverride) {
    created = await createOrSaveRawMarkdownPost(params.draft.rawMarkdownFile, {
      allowUpdate: isUpdate,
    });
  } else {
    const verifiedRelated = params.draft.related?.length
      ? indexEngine.verifyExistingSlugs(params.draft.related, params.editingSlug || undefined)
      : undefined;
    created = await createPostOnDisk({
      slug: isUpdate ? params.editingSlug || params.draft.slugPreview : undefined,
      skill: params.draft.skill || 'moment',
      visibility: effectiveVisibility,
      markdown: params.draft.markdown || '',
      tags: params.draft.tags?.length ? params.draft.tags : ['日常'],
      related: verifiedRelated,
      title: params.draft.title,
      excerpt: params.draft.excerpt,
      location: params.draft.location,
      quoteSource: params.draft.quoteSource,
      media: params.draft.media,
    });
  }

  await indexEngine.rebuildAll();
  const siteBase = getPublicSiteUrl(params.requestUrl);
  const relativeUrl = `/post/${created.slug}`;

  await markDraftSessionPublished(params.sessionId, {
    slug: created.slug,
    url: relativeUrl,
    title: created.title,
    visibility: created.visibility,
    isUpdate,
    publishedAt: new Date().toISOString(),
  });

  return {
    slug: created.slug,
    title: created.title,
    skill: created.skill,
    visibility: created.visibility,
    url: `${siteBase}${relativeUrl}`,
    timelineUrl: `${siteBase}/timeline`,
  };
}
