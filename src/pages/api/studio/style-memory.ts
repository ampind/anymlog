import type { APIRoute } from 'astro';
import {
  approveStyleSuggestion,
  dismissStyleSuggestion,
  getStyleMemory,
  listStyleSuggestions,
  saveStyleMemory,
} from '../../../lib/agent/style-memory';

export const GET: APIRoute = async () => {
  const [memory, suggestions] = await Promise.all([getStyleMemory(), listStyleSuggestions()]);
  return Response.json({ ok: true, memory, suggestions });
};

export const PUT: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as { memory?: string };
    const saved = await saveStyleMemory(typeof body.memory === 'string' ? body.memory : '');
    return Response.json({ ok: true, memory: saved });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '保存文风记忆失败' },
      { status: 400 }
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as { action?: 'approve' | 'dismiss'; id?: string };
    const id = String(body.id || '').trim();
    if (!id) {
      return Response.json({ ok: false, error: '缺少建议 ID' }, { status: 400 });
    }
    if (body.action === 'approve') {
      const res = await approveStyleSuggestion(id);
      return Response.json({ ok: true, memory: res.memory, suggestions: res.suggestions });
    }
    if (body.action === 'dismiss') {
      const suggestions = await dismissStyleSuggestion(id);
      return Response.json({ ok: true, suggestions });
    }
    return Response.json({ ok: false, error: '不支持的操作类型' }, { status: 400 });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '处理文风建议失败' },
      { status: 400 }
    );
  }
};
