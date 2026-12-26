import type { APIRoute } from 'astro';
import { withHeadlessApiAudit } from '../../../lib/api/v1-auth';
import { getSystemPrompt } from '../../../lib/storage/config-repo';
import { indexEngine } from '../../../lib/storage/index-engine';
import { getSiteConfig, interpolateSiteCopy } from '../../../lib/storage/site-config-repo';

export const GET: APIRoute = async ({ request }) => {
  return withHeadlessApiAudit(request, 'GET /api/v1/context', async () => {
    await indexEngine.ensureReady();
    const [siteConfig, systemPrompt, allSkills, tags, allPosts] = await Promise.all([
      getSiteConfig(),
      getSystemPrompt(),
      indexEngine.getSkills(),
      indexEngine.getActiveTags({ includePrivate: true }),
      indexEngine.getAllPostsHydrated({ includePrivate: true }),
    ]);
    const skills = allSkills.map((s) => ({
      slug: s.slug,
      name: s.name,
      description: s.description,
      layout: s.layout,
      maxLinesCollapsed: s.maxLinesCollapsed,
      instructions: s.instructions,
    }));
    const recentPosts = allPosts.slice(0, 12).map(({ post: p }) => ({
      slug: p.slug,
      skill: p.skill,
      visibility: p.visibility,
      title: p.title || null,
      excerpt: p.excerpt || p.plainText.slice(0, 80),
      tags: p.tags,
      createdAt: p.createdAt,
    }));

    return {
      summary: `拉取站点上下文（${skills.length} Skills, ${tags.length} 标签）`,
      response: Response.json({
        ok: true,
        site: {
          siteName: siteConfig.siteName,
          ownerName: siteConfig.ownerName,
        },
        systemPrompt: interpolateSiteCopy(systemPrompt, {
          siteName: siteConfig.siteName,
          ownerName: siteConfig.ownerName,
        }),
        skills,
        tags,
        recentPosts,
      }),
    };
  });
};
