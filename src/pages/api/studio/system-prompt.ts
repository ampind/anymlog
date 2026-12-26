import type { APIRoute } from 'astro';
import {
  getDefaultSystemPrompt,
  getSystemPrompt,
  saveSystemPrompt,
} from '../../../lib/storage/config-repo';
import { getSiteConfig } from '../../../lib/storage/site-config-repo';

export const GET: APIRoute = async () => {
  const [content, site] = await Promise.all([getSystemPrompt(), getSiteConfig()]);
  return Response.json({
    ok: true,
    content,
    defaultTemplate: getDefaultSystemPrompt(site.locale),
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
