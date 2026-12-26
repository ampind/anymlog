import type { APIRoute } from 'astro';
import { runStudioPublishingTurn } from '../../../../lib/agent/runtime';
import { authenticateHeadlessApiRequest } from '../../../../lib/api/v1-auth';
import { publishDraftVersionToDisk, sanitizeV1MediaArray } from '../../../../lib/api/v1-publish';
import { rateLimiter } from '../../../../lib/auth/rate-limit';
import { recordHeadlessApiCallLog } from '../../../../lib/storage/headless-api-repo';
import type { PostMediaItem } from '../../../../lib/storage/types';

export const POST: APIRoute = async ({ request, url }) => {
  const auth = await authenticateHeadlessApiRequest(request);
  if (!auth.ok) return auth.response;

  const tokenRate = rateLimiter.check(`v1-agent-chat:${auth.caller.tokenId}`, 30, 60_000);
  if (!tokenRate.allowed) {
    return Response.json(
      { ok: false, error: `Agent 调用过于频繁，请 ${tokenRate.retryAfterSec} 秒后再试` },
      { status: 429, headers: { 'Retry-After': String(tokenRate.retryAfterSec) } }
    );
  }

  const startedAt = Date.now();
  let body: {
    sessionId?: string;
    message?: string;
    media?: PostMediaItem[];
    editingSlug?: string | null;
    autoPublish?: boolean;
    visibility?: 'public' | 'private';
  } = {};

  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '请求体须为合法 JSON' }, { status: 400 });
  }

  const sessionId = (body.sessionId || `sess_api_${Date.now()}`).trim();
  const userText = (body.message || '').trim();
  let newMedia: PostMediaItem[] = [];
  try {
    newMedia = sanitizeV1MediaArray(body.media) || [];
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '媒体参数无效' },
      { status: 400 }
    );
  }

  if (!userText && newMedia.length === 0) {
    return Response.json({ ok: false, error: '请提供 message 文字或 media 素材' }, { status: 400 });
  }

  const autoPublish = Boolean(body.autoPublish);
  const visibilityOverride =
    body.visibility === 'private' || body.visibility === 'public' ? body.visibility : undefined;
  const wantsStream =
    url.searchParams.get('stream') === '1' ||
    (request.headers.get('accept') || '').toLowerCase().includes('text/event-stream');

  const promptText =
    userText || '请为我上传的这组素材配一段契合站点气质的简短记录。';

  if (!wantsStream) {
    try {
      const result = await runStudioPublishingTurn({
        sessionId,
        userText: promptText,
        newMedia,
        editingSlug: body.editingSlug,
        signal: request.signal,
        callbacks: {
          onDelta() {},
          onStatus() {},
          onDraftEmitted() {},
        },
      });

      let publishedPost = null;
      if (autoPublish && result.emittedDraft) {
        publishedPost = await publishDraftVersionToDisk({
          sessionId: result.session.sessionId,
          draft: result.emittedDraft,
          requestUrl: url,
          visibilityOverride,
          editingSlug: body.editingSlug,
        });
      }

      await recordHeadlessApiCallLog({
        tokenId: auth.caller.tokenId,
        clientName: auth.caller.clientName,
        endpoint: 'POST /api/v1/agent/chat',
        status: 'ok',
        durationMs: Date.now() - startedAt,
        summary: publishedPost
          ? `极速发帖 ${publishedPost.slug}`
          : `对话 ${result.session.sessionId}${result.emittedDraft ? ` (${result.emittedDraft.version})` : ''}`,
      });

      return Response.json({
        ok: true,
        sessionId: result.session.sessionId,
        replyText: result.replyText,
        draft: result.emittedDraft || null,
        publishedPost,
      });
    } catch (err: unknown) {
      const message = (err as Error)?.message || 'AI 助手创作异常';
      await recordHeadlessApiCallLog({
        tokenId: auth.caller.tokenId,
        clientName: auth.caller.clientName,
        endpoint: 'POST /api/v1/agent/chat',
        status: 'error',
        durationMs: Date.now() - startedAt,
        summary: message.slice(0, 120),
      });
      return Response.json({ ok: false, error: message }, { status: 500 });
    }
  }

  // SSE streaming mode (?stream=1 or Accept: text/event-stream)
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

      heartbeatTimer = setInterval(() => {
        sendRaw(': ping\n\n');
      }, 15_000);

      try {
        const result = await runStudioPublishingTurn({
          sessionId,
          userText: promptText,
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

        let publishedPost = null;
        if (autoPublish && result.emittedDraft) {
          publishedPost = await publishDraftVersionToDisk({
            sessionId: result.session.sessionId,
            draft: result.emittedDraft,
            requestUrl: url,
            visibilityOverride,
            editingSlug: body.editingSlug,
          });
          sendEvent('published', { post: publishedPost });
        }

        await recordHeadlessApiCallLog({
          tokenId: auth.caller.tokenId,
          clientName: auth.caller.clientName,
          endpoint: 'POST /api/v1/agent/chat',
          status: 'ok',
          durationMs: Date.now() - startedAt,
          summary: publishedPost
            ? `SSE 极速发帖 ${publishedPost.slug}`
            : `SSE 对话 ${result.session.sessionId}`,
        });

        sendEvent('done', {
          ok: true,
          sessionId: result.session.sessionId,
          replyText: result.replyText,
          draft: result.emittedDraft || null,
          publishedPost,
        });
      } catch (err: unknown) {
        const message = (err as Error)?.message || 'AI 助手创作异常';
        await recordHeadlessApiCallLog({
          tokenId: auth.caller.tokenId,
          clientName: auth.caller.clientName,
          endpoint: 'POST /api/v1/agent/chat',
          status: 'error',
          durationMs: Date.now() - startedAt,
          summary: message.slice(0, 120),
        });
        if (!request.signal.aborted) {
          sendEvent('error', { ok: false, error: message });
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
