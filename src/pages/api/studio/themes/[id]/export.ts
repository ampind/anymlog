import type { APIRoute } from 'astro';
import { exportThemeAsZipBuffer } from '../../../../../lib/storage/theme-pack-zip';
import { getThemeById } from '../../../../../lib/storage/themes-repo';

export const GET: APIRoute = async ({ params }) => {
  const id = params.id || '';
  const theme = await getThemeById(id);
  if (!theme) {
    return Response.json({ ok: false, error: '未找到该主题' }, { status: 404 });
  }

  const zipBuf = await exportThemeAsZipBuffer(theme);
  return new Response(new Uint8Array(zipBuf), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(theme.id)}.anymlog-theme.zip"`,
      'Cache-Control': 'no-store',
    },
  });
};
