import type { APIRoute } from 'astro';
import { buildLocalFullBackupArchive } from '../../../../lib/backup/engine';

export const GET: APIRoute = async ({ url }) => {
  try {
    const includeDraftsParam = url.searchParams.get('includeDrafts');
    const includeDrafts = includeDraftsParam === null ? undefined : includeDraftsParam === '1';
    const { fileName, buffer } = await buildLocalFullBackupArchive({ includeDrafts });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(buffer.byteLength),
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '打包本地备份失败' },
      { status: 400 }
    );
  }
};
