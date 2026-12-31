import type { APIRoute } from 'astro';
import { saveSiteConfig } from '../../../../../lib/storage/site-config-repo';
import { getThemeById } from '../../../../../lib/storage/themes-repo';

export const POST: APIRoute = async ({ params }) => {
  const id = params.id || '';
  const theme = await getThemeById(id);
  if (!theme) {
    return Response.json({ ok: false, error: '未找到目标主题' }, { status: 404 });
  }

  // Strictly decoupled: activating a theme never overwrites site name, owner name, or welcome copy.
  const site = await saveSiteConfig({
    activeThemeId: theme.id,
  });

  return Response.json({
    ok: true,
    site,
    activeTheme: theme,
  });
};
