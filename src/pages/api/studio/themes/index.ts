import type { APIRoute } from 'astro';
import { getSiteConfig } from '../../../../lib/storage/site-config-repo';
import {
  createCustomTheme,
  listAllThemes,
  type ThemeDefinition,
} from '../../../../lib/storage/themes-repo';

export const GET: APIRoute = async () => {
  const [themes, site] = await Promise.all([listAllThemes(), getSiteConfig()]);
  return Response.json({
    ok: true,
    activeThemeId: site.activeThemeId,
    themes,
  });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      baseThemeId?: string;
      theme?: Partial<ThemeDefinition>;
    };
    const created = await createCustomTheme({
      baseThemeId: body.baseThemeId,
      theme: body.theme,
    });
    const themes = await listAllThemes();
    return Response.json({ ok: true, theme: created, themes });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '创建或导入主题失败' },
      { status: 400 }
    );
  }
};
