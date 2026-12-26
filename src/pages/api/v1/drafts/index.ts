import type { APIRoute } from 'astro';
import { withHeadlessApiAudit } from '../../../../lib/api/v1-auth';
import { listUnpublishedDraftSessions } from '../../../../lib/storage/draft-sessions-repo';

export const GET: APIRoute = async ({ request, url }) => {
  return withHeadlessApiAudit(request, 'GET /api/v1/drafts', async () => {
    const rawLimit = Number(url.searchParams.get('limit') || '15');
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 15;
    const sessions = await listUnpublishedDraftSessions(limit);
    return {
      summary: `列出 ${sessions.length} 条未发布草稿会话`,
      response: Response.json({ ok: true, sessions }),
    };
  });
};
