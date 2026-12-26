import type { APIRoute } from 'astro';
import { runStudioPublishingTurn } from '../../../../lib/agent/runtime';
import {
  clearUnpublishedDraftSessions,
  deleteDraftSession,
  draftSessionExists,
  getDraftSession,
  listUnpublishedDraftSessions,
  updateDraftVersionInSession,
} from '../../../../lib/storage/draft-sessions-repo';
import type { PostMediaItem } from '../../../../lib/storage/types';

export const GET: APIRoute = async ({ url }) => {
  if (url.searchParams.get('list') === '1') {
    const sessions = await listUnpublishedDraftSessions(15);
    return Response.json({ ok: true, sessions });
  }
  const sessionId = (url.searchParams.get('sessionId') || '').trim();
  if (!sessionId) {
    return Response.json({ ok: false, error: '缺少 sessionId' }, { status: 400 });
  }
  const exists = await draftSessionExists(sessionId);
  const session = await getDraftSession(sessionId);
  return Response.json({ ok: true, exists, session });
};

export const DELETE: APIRoute = async ({ url }) => {
  if (url.searchParams.get('clearAll') === '1') {
    const removed = await clearUnpublishedDraftSessions();
    return Response.json({ ok: true, removed });
  }
  const sessionId = (url.searchParams.get('sessionId') || '').trim();
  if (!sessionId) {
    return Response.json({ ok: false, error: '缺少 sessionId' }, { status: 400 });
  }
  const deleted = await deleteDraftSession(sessionId);
  return Response.json({ ok: true, deleted });
};

export const PATCH: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      sessionId?: string;
      version?: string;
      rawMarkdownFile?: string;
      title?: string;
      excerpt?: string;
      markdown?: string;
      tags?: string[];
      related?: string[];
      media?: PostMediaItem[];
      visibility?: 'public' | 'private';
    };
    const sessionId = (body.sessionId || '').trim();
    const version = (body.version || '').trim();
    if (!sessionId || !version) {
      return Response.json({ ok: false, error: '缺少 sessionId 或 version' }, { status: 400 });
    }
    const draft = await updateDraftVersionInSession(sessionId, version, {
      rawMarkdownFile: body.rawMarkdownFile,
      title: body.title,
      excerpt: body.excerpt,
      markdown: body.markdown,
      tags: body.tags,
      related: body.related,
      media: Array.isArray(body.media) ? body.media : undefined,
      visibility: body.visibility,
    });
    if (!draft) {
      return Response.json({ ok: false, error: '未找到对应草稿版本' }, { status: 404 });
    }
    return Response.json({ ok: true, draft });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '草稿格式解析失败，请检查 Frontmatter 语法' },
      { status: 400 }
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  let body: {
    sessionId?: string;
    message?: string;
    media?: PostMediaItem[];
    editingSlug?: string | null;
  } = {};

  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '请求格式错误' }, { status: 400 });
  }

  const sessionId = (body.sessionId || `sess_${Date.now()}`).trim();
  const userText = (body.message || '').trim();
  const newMedia = Array.isArray(body.media) ? body.media : [];

  if (!userText && newMedia.length === 0) {
    return Response.json({ ok: false, error: '请输入随想文字或上传媒体素材' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  let streamClosed = false;
  let heartbeatTimer: NodeJS.Timeout | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const markClosed = () => {
        streamClosed = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
      };

      request.signal.addEventListener('abort', markClosed, { once: true });

      const sendRaw = (chunk: string) => {
        if (streamClosed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          markClosed();
        }
      };

      const sendEvent = (event: string, data: unknown) => {
        sendRaw(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      // Keep reverse-proxy SSE connection alive during multi-hop web_search / fetch_url turns
      heartbeatTimer = setInterval(() => {
        sendRaw(': ping\n\n');
      }, 15_000);

      try {
        const result = await runStudioPublishingTurn({
          sessionId,
          userText: userText || '请为我上传的这组素材配一段自然克制的简短记录。',
          newMedia,
          editingSlug: body.editingSlug,
          signal: request.signal,
          callbacks: {
            onDelta(delta) {
              sendEvent('delta', { delta });
            },
            onStatus(status) {
              sendEvent('status', { status });
            },
            onDraftEmitted(draft, skillLabel) {
              sendEvent('draft', { draft, skillLabel });
            },
          },
        });

        sendEvent('done', {
          ok: true,
          sessionId: result.session.sessionId,
          replyText: result.replyText,
          draft: result.emittedDraft || null,
        });
      } catch (err: unknown) {
        if (!request.signal.aborted) {
          sendEvent('error', {
            ok: false,
            error: (err as Error)?.message || 'AI 助手创作时遇到异常',
          });
        }
      } finally {
        if (!streamClosed) {
          markClosed();
          try {
            controller.close();
          } catch (closeErr) {
            void closeErr;
          }
        } else {
          markClosed();
        }
      }
    },
    cancel() {
      streamClosed = true;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
};
