import { indexEngine } from '../storage/index-engine';

/**
 * Code-side pre-retrieval of candidate related posts before calling the LLM
 * (inspired by AnyTuck ArchivePrep: deterministic recall avoids unbounded agent search loops).
 * Studio is admin-only, so private posts may also be linked (frontend filters visibility by viewer).
 */
export async function buildCandidateRelatedContextBlock(params: {
  queryText: string;
  tags?: string[];
  excludeSlug?: string | null;
}): Promise<string> {
  const candidates = await indexEngine.findCandidateRelatedPosts(
    params.queryText,
    params.tags || [],
    { excludeSlug: params.excludeSlug, limit: 6 }
  );

  if (candidates.length === 0) {
    return '\n\n[站内候选相关旧帖：暂无明显相关的旧帖，请将 related 留空数组 []，勿硬凑。]';
  }

  const lines = candidates.map((p, idx) => {
    const title = p.title || p.plainText.slice(0, 22) || p.slug;
    const summary = (p.excerpt || p.plainText.slice(0, 50)).replace(/\s+/g, ' ').trim();
    const priv = p.visibility === 'private' ? ' [私密]' : '';
    const tags = p.tags.length > 0 ? p.tags.map((t) => `#${t}`).join(' ') : '';
    return `${idx + 1}. slug="${p.slug}"${priv} | 标题: ${title} | 标签: ${tags} | 摘要: ${summary}`;
  });

  return `\n\n[站内候选相关旧帖（仅在主题确实相关时从下方挑选 1~4 个 slug 填入 emit_draft.related；不相关则留空 []，严禁编造 slug）：\n${lines.join('\n')}\n]`;
}

export async function verifyDraftRelatedSlugs(
  rawRelated: string[] | undefined,
  excludeSlug?: string | null
): Promise<string[]> {
  if (!rawRelated || rawRelated.length === 0) return [];
  const { kept, dropped } = await indexEngine.verifyExistingSlugs(rawRelated, excludeSlug);
  if (dropped.length > 0) {
    console.warn(`[related-guard] Dropped non-existent related slugs: ${dropped.join(', ')}`);
  }
  return kept;
}
