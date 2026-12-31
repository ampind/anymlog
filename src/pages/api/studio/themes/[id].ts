import type { APIRoute } from 'astro';
import { getSiteConfig, saveSiteConfig } from '../../../../lib/storage/site-config-repo';
import {
  deleteCustomTheme,
  getThemeById,
  listAllThemes,
} from '../../../../lib/storage/themes-repo';

export const GET: APIRoute = async ({ params }) => {
  const id = params.id || '';
  const theme = await getThemeById(id);
  if (!theme) {
    return Response.json({ ok: false, error: '未找到该主题' }, { status: 404 });
  }
  return Response.json({ ok: true, theme });
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = params.id || '';
  try {
    const deleted = await deleteCustomTheme(id);
    if (!deleted) {
      return Response.json({ ok: false, error: '未找到该自定义主题' }, { status: 404 });
    }
    const site = await getSiteConfig();
    if (site.activeThemeId === id) {
      await saveSiteConfig({ activeThemeId: 'song-ink' });
    }
    const [themes, freshSite] = await Promise.all([listAllThemes(), getSiteConfig()]);
    return Response.json({ ok: true, activeThemeId: freshSite.activeThemeId, themes });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '删除主题失败' },
      { status: 400 }
    );
  }
};
