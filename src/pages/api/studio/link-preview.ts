import type { APIRoute } from 'astro';
import { fetchAndLocalizeLinkPreview } from '../../../lib/link-preview';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as { url?: string };
    const url = String(body.url || '').trim();
    if (!url) {
      return Response.json({ ok: false, error: '缺少目标链接 url' }, { status: 400 });
    }
    const card = await fetchAndLocalizeLinkPreview(url);
    if (!card) {
      return Response.json({ ok: false, error: '无法抓取该网页预览信息' }, { status: 422 });
    }
    return Response.json({ ok: true, card });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '外链预览抓取失败' },
      { status: 400 }
    );
  }
};
