import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type } from '@sinclair/typebox';
import { indexEngine } from '../storage/index-engine';

const DEFAULT_SEARCH_LIMIT = 8;
const MAX_SEARCH_LIMIT = 15;

export async function searchBlogPostsForAgent(params: {
  query?: string;
  tag?: string;
  yearMonth?: string;
  visibility?: 'all' | 'public' | 'private';
  limit?: number;
}) {
  const limit = Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.trunc(params.limit || DEFAULT_SEARCH_LIMIT)));
  const visibility = params.visibility || 'all';
  const query = (params.query || '').trim();
  const tag = (params.tag || '').replace(/^#+/, '').trim() || undefined;
  const yearMonth = (params.yearMonth || '').trim() || undefined;

  const baseList = query
    ? await indexEngine.searchPosts(query, { includePrivate: visibility !== 'public' })
    : await indexEngine.getAllPostsHydrated({
        tag,
        yearMonth,
        includePrivate: visibility !== 'public',
      });

  const filtered = baseList.filter((item) => {
    const p = item.post;
    if (visibility === 'private' && p.visibility !== 'private') return false;
    if (visibility === 'public' && p.visibility === 'private') return false;
    if (tag && !p.tags.includes(tag)) return false;
    if (yearMonth && p.yearMonth !== yearMonth && !p.createdAt.startsWith(yearMonth)) return false;
    return true;
  });

  return filtered.slice(0, limit).map(({ post }) => ({
    slug: post.slug,
    title: post.title || post.markdown.slice(0, 28).replace(/\s+/g, ' '),
    date: (post.createdAt || '').slice(0, 10),
    skill: post.skill,
    visibility: post.visibility,
    tags: post.tags,
    excerpt: (post.excerpt || post.markdown.replace(/\s+/g, ' ').slice(0, 100)).slice(0, 120),
  }));
}

export async function readBlogPostForAgent(slug: string, maxChars = 10_000): Promise<{
  found: boolean;
  text: string;
  slug: string;
}> {
  const cleanSlug = String(slug || '').trim();
  if (!cleanSlug) {
    return { found: false, slug: '', text: '请提供有效的文章 slug。' };
  }
  const hydrated = await indexEngine.getPostBySlugHydrated(cleanSlug, { includePrivate: true });
  if (!hydrated) {
    return { found: false, slug: cleanSlug, text: `未找到 slug 为「${cleanSlug}」的站内文章。` };
  }
  const { post } = hydrated;
  const body = post.markdown.length > maxChars
    ? `${post.markdown.slice(0, maxChars)}\n\n[正文较长，已截断至前 ${maxChars} 字]`
    : post.markdown;

  const metaLines = [
    `标题：${post.title || '（无标题短记）'}`,
    `Slug：${post.slug}`,
    `日期：${(post.createdAt || '').slice(0, 10)}`,
    `分类：${post.skill}`,
    `可见性：${post.visibility === 'private' ? 'private（仅作者私密可见，引用公开文章时注意勿泄露私密细节）' : 'public（公开）'}`,
    post.tags.length > 0 ? `标签：${post.tags.map((t) => `#${t}`).join(' ')}` : '',
    post.location ? `地点：${post.location}` : '',
    post.quoteSource ? `出处：${post.quoteSource}` : '',
    post.excerpt ? `摘要：${post.excerpt}` : '',
  ].filter(Boolean);

  return {
    found: true,
    slug: post.slug,
    text: `${metaLines.join('\n')}\n\n---\n${body}`,
  };
}

export function createBlogArchiveTools(opts: {
  maxReadChars?: number;
  onStatus: (statusText: string) => void;
}): AgentTool<any>[] {
  const searchParams = Type.Object({
    query: Type.Optional(Type.String({ description: '关键词（匹配标题、正文、标签或摘要）' })),
    tag: Type.Optional(Type.String({ description: '按单个标签筛选（不含 #）' })),
    yearMonth: Type.Optional(Type.String({ description: '按月份筛选，如 "2026-12"' })),
    visibility: Type.Optional(
      Type.Union([Type.Literal('all'), Type.Literal('public'), Type.Literal('private')], {
        description: '可见范围筛选，默认 all（包含公开与私密）',
      })
    ),
    limit: Type.Optional(Type.Number({ description: '返回条数上限（默认 8，最多 15）' })),
  });

  const searchPostsTool: AgentTool<typeof searchParams> = {
    name: 'search_posts',
    label: '检索站内旧帖',
    description:
      '按关键词、标签或月份检索博客已发布的旧帖列表（返回 slug、标题、日期、标签与摘要）。当作者提到之前写过的文章、需要关联阅读或查阅旧记录时使用。',
    parameters: searchParams,
    async execute(_toolCallId, params) {
      const hint = params.query || params.tag || params.yearMonth || '近期文章';
      opts.onStatus(`正在站内检索旧帖「${hint}」…`);
      const items = await searchBlogPostsForAgent(params);
      if (items.length === 0) {
        return {
          content: [{ type: 'text', text: '未检索到匹配的站内旧帖。' }],
          details: { count: 0 },
        };
      }
      const lines = items.map(
        (it, i) =>
          `[${i + 1}] ${it.date} | slug=${it.slug} | ${it.title} [${it.skill}${it.visibility === 'private' ? ', 私密' : ''}] ${it.tags.map((t) => `#${t}`).join(' ')}\n    摘要：${it.excerpt}`
      );
      return {
        content: [{ type: 'text', text: `共找到 ${items.length} 篇站内旧帖：\n${lines.join('\n')}` }],
        details: { count: items.length, slugs: items.map((x) => x.slug) },
      };
    },
  };

  const readParams = Type.Object({
    slug: Type.String({ description: '要精读全文的站内文章 slug（可从 search_posts 或候选旧帖获取）' }),
  });

  const readPostTool: AgentTool<typeof readParams> = {
    name: 'read_post',
    label: '精读站内旧帖全文',
    description: '按 slug 读取指定站内旧帖的完整 Markdown 正文与元信息，用于精准引用原话、衔接前文或核对旧记录。',
    parameters: readParams,
    async execute(_toolCallId, params) {
      opts.onStatus(`正在精读站内旧帖「${params.slug}」…`);
      const res = await readBlogPostForAgent(params.slug, opts.maxReadChars || 10_000);
      return {
        content: [{ type: 'text', text: res.text }],
        details: { slug: res.slug, found: res.found },
        ...(res.found ? {} : { isError: true }),
      };
    },
  };

  return [searchPostsTool, readPostTool];
}
