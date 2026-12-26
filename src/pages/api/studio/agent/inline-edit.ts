import type { APIRoute } from 'astro';
import { streamInlineEdit } from '../../../../lib/agent/inline-edit';

export const POST: APIRoute = async ({ request }) => {
  let body: {
    selectedText?: string;
    beforeText?: string;
    afterText?: string;
    instruction?: string;
    preset?: string;
  } = {};

  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '请求格式错误' }, { status: 400 });
  }

  const selectedText = String(body.selectedText || '').trim();
  if (!selectedText) {
    return Response.json({ ok: false, error: '请先划选需要改写的文字片段' }, { status: 400 });
  }
  if (selectedText.length > 4000) {
    return Response.json({ ok: false, error: '单次划选改写请控制在 4000 字以内' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      request.signal.addEventListener('abort', () => {
        closed = true;
      }, { once: true });

      try {
        const result = await streamInlineEdit({
          selectedText,
          beforeText: body.beforeText,
          afterText: body.afterText,
          instruction: body.instruction,
          preset: body.preset,
          signal: request.signal,
          onDelta: (delta) => sendEvent('delta', { text: delta }),
        });
        sendEvent('done', { ok: true, text: result.text });
      } catch (err: unknown) {
        if (!request.signal.aborted) {
          sendEvent('error', { error: (err as Error)?.message || 'AI 局部改写失败' });
        }
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch (closeErr) {
            void closeErr;
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
};
