import type { APIRoute } from 'astro';
import { getSiteConfig, saveSiteConfig } from '../../../../../lib/storage/site-config-repo';
import { getThemeById } from '../../../../../lib/storage/themes-repo';

export const POST: APIRoute = async ({ params, request }) => {
  const id = params.id || '';
  const theme = await getThemeById(id);
  if (!theme) {
    return Response.json({ ok: false, error: '未找到目标主题' }, { status: 404 });
  }

  let applyCopyPresets = false;
  if (request.headers.get('content-type')?.includes('application/json')) {
    const rawText = await request.text();
    if (rawText.trim()) {
      const body = JSON.parse(rawText) as { applyCopyPresets?: boolean };
      applyCopyPresets = Boolean(body?.applyCopyPresets);
    }
  }

  const current = await getSiteConfig();
  const site = await saveSiteConfig({
    activeThemeId: theme.id,
    ...(applyCopyPresets && theme.copyPresets
      ? {
          porch: {
            ...current.porch,
            ...theme.copyPresets,
          },
        }
      : {}),
  });

  return Response.json({
    ok: true,
    site,
    activeTheme: theme,
  });
};
