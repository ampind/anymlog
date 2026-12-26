import type { APIRoute } from 'astro';
import { withHeadlessApiAudit } from '../../../../lib/api/v1-auth';
import {
  deleteDraftSession,
  draftSessionExists,
  getDraftSession,
} from '../../../../lib/storage/draft-sessions-repo';

export const GET: APIRoute = async ({ params, request }) => {
  const sessionId = (params.sessionId || '').trim();
  return withHeadlessApiAudit(request, `GET /api/v1/drafts/${sessionId}`, async () => {
    if (!sessionId) {
      return {
        summary: '缺少 sessionId',
        response: Response.json({ ok: false, error: '缺少 sessionId' }, { status: 400 }),
      };
    }
    const exists = await draftSessionExists(sessionId);
    if (!exists) {
      return {
        summary: `草稿会话不存在 ${sessionId}`,
        response: Response.json({ ok: false, error: '未找到对应草稿会话' }, { status: 404 }),
      };
    }
    const session = await getDraftSession(sessionId);
    return {
      summary: `读取草稿会话 ${sessionId}`,
      response: Response.json({ ok: true, session }),
    };
  });
};

export const DELETE: APIRoute = async ({ params, request }) => {
  const sessionId = (params.sessionId || '').trim();
  return withHeadlessApiAudit(request, `DELETE /api/v1/drafts/${sessionId}`, async () => {
    if (!sessionId) {
      return {
        summary: '缺少 sessionId',
        response: Response.json({ ok: false, error: '缺少 sessionId' }, { status: 400 }),
      };
    }
    const deleted = await deleteDraftSession(sessionId);
    return {
      summary: `删除草稿会话 ${sessionId}`,
      response: Response.json({ ok: true, deleted }),
    };
  });
};
