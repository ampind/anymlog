import type { APIRoute } from 'astro';
import { buildUniversalAgentSkillMarkdown } from '../../../lib/api/skill-template';
import { withHeadlessApiAudit } from '../../../lib/api/v1-auth';
import { getPublicSiteUrl } from '../../../lib/env';
import { getSiteConfig } from '../../../lib/storage/site-config-repo';

export const GET: APIRoute = async ({ request, url }) => {
  return withHeadlessApiAudit(request, 'GET /api/v1/skill.md', async () => {
    const siteConfig = await getSiteConfig();
    const markdown = buildUniversalAgentSkillMarkdown({
      siteName: siteConfig.siteName,
      siteUrl: getPublicSiteUrl(url),
    });
    return {
      summary: '导出通用 Agent SKILL.md 模板',
      response: new Response(markdown, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }),
    };
  });
};
