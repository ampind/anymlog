import type { APIRoute } from 'astro';
import { withHeadlessApiAudit } from '../../../../../lib/api/v1-auth';
import { publishDraftVersionToDisk } from '../../../../../lib/api/v1-publish';
import { draftSessionExists, getDraftSession } from '../../../../../lib/storage/draft-sessions-repo';

export const POST: APIRoute = async ({ params, request, url }) => {
  const sessionId = (params.sessionId || '').trim();
  return withHeadlessApiAudit(request, `POST /api/v1/drafts/${sessionId}/publish`, async () => {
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

    let body: { version?: string; visibility?: 'public' | 'private' } = {};
    const rawText = await request.text();
    if (rawText.trim()) {
      try {
        body = JSON.parse(rawText);
      } catch (err) {
        return {
          summary: `请求体 JSON 解析失败: ${(err as Error)?.message || ''}`,
          response: Response.json({ ok: false, error: '请求体须为合法 JSON' }, { status: 400 }),
        };
      }
    }

    const session = await getDraftSession(sessionId);
    const versionKey = (body.version || session.latestVersion || '').trim();
    const targetDraft = versionKey ? session.drafts[versionKey] : null;
    if (!targetDraft) {
      return {
        summary: `草稿会话无可用版本 ${sessionId}`,
        response: Response.json(
          { ok: false, error: '该草稿会话尚未生成可发布的草稿版本' },
          { status: 400 }
        ),
      };
    }

    const visibilityOverride =
      body.visibility === 'private' || body.visibility === 'public' ? body.visibility : undefined;

    const post = await publishDraftVersionToDisk({
      sessionId,
      draft: targetDraft,
      requestUrl: url,
      visibilityOverride,
      editingSlug: session.editingSlug,
    });

    return {
      summary: `发布草稿 ${sessionId} -> ${post.slug}`,
      response: Response.json({ ok: true, post }),
    };
  });
};
