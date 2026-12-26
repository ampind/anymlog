import type { APIRoute } from 'astro';
import {
  DEFAULT_SYSTEM_PROMPT,
  getSystemPrompt,
  saveSystemPrompt,
} from '../../../lib/storage/config-repo';

export const GET: APIRoute = async () => {
  const content = await getSystemPrompt();
  return Response.json({
    ok: true,
    content,
    defaultTemplate: DEFAULT_SYSTEM_PROMPT,
  });
};

export const PUT: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as { content?: string };
    const saved = await saveSystemPrompt(body.content || '');
    return Response.json({ ok: true, content: saved });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '保存失败' },
      { status: 400 }
    );
  }
};
