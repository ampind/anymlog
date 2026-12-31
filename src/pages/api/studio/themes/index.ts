import type { APIRoute } from 'astro';
import { getSiteConfig } from '../../../../lib/storage/site-config-repo';
import {
  createCustomTheme,
  importThemeFromZipBuffer,
  listAllThemes,
  type ThemeDefinition,
} from '../../../../lib/storage/themes-repo';

export const GET: APIRoute = async () => {
  const [themes, site] = await Promise.all([listAllThemes(), getSiteConfig()]);
  return Response.json({
    ok: true,
    activeThemeId: site.activeThemeId,
    timelineLayout: site.timelineLayout || 'theme-default',
    themes,
  });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const contentType = request.headers.get('content-type') || '';

    // 1. Multipart file upload (.zip Theme Pack v2 or single .json)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return Response.json({ ok: false, error: '请先选择 .zip 或 .json 主题包文件' }, { status: 400 });
      }
      const lowerName = file.name.toLowerCase();
      const buf = Buffer.from(await file.arrayBuffer());
      if (buf.length === 0) {
        return Response.json({ ok: false, error: '上传文件为空' }, { status: 400 });
      }

      let created: ThemeDefinition;
      if (lowerName.endsWith('.zip') || file.type === 'application/zip' || (buf[0] === 0x50 && buf[1] === 0x4b)) {
        created = await importThemeFromZipBuffer(buf);
      } else if (lowerName.endsWith('.json') || file.type === 'application/json') {
        const parsed = JSON.parse(buf.toString('utf-8')) as Partial<ThemeDefinition>;
        created = await createCustomTheme({ theme: parsed });
      } else {
        return Response.json(
          { ok: false, error: '仅支持导入 .zip 主题包或 .json 主题文件' },
          { status: 400 }
        );
      }

      const themes = await listAllThemes();
      return Response.json({ ok: true, theme: created, themes });
    }

    // 2. Direct JSON import
    const body = (await request.json()) as {
      baseThemeId?: string;
      theme?: Partial<ThemeDefinition>;
    } & Partial<ThemeDefinition>;
    const themePayload = body.theme && typeof body.theme === 'object' ? body.theme : body;
    const created = await createCustomTheme({
      baseThemeId: body.baseThemeId,
      theme: themePayload,
    });
    const themes = await listAllThemes();
    return Response.json({ ok: true, theme: created, themes });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '导入主题包失败' },
      { status: 400 }
    );
  }
};
