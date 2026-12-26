import type { APIRoute } from 'astro';
import { getBackupConfigPublicView } from '../../../../lib/backup/config-repo';
import {
  restoreFromArchiveBuffer,
  restoreFromCloudSnapshot,
} from '../../../../lib/backup/engine';

const MAX_UPLOAD_RESTORE_BYTES = 256 * 1024 * 1024; // 256MB

export const POST: APIRoute = async ({ request }) => {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  try {
    if (ct.includes('multipart/form-data')) {
      const fd = await request.formData();
      const file = fd.get('file');
      const passphrase = typeof fd.get('passphrase') === 'string' ? String(fd.get('passphrase')) : undefined;
      if (!(file instanceof File) || file.size === 0) {
        return Response.json({ ok: false, error: '请选择有效的备份包文件（.tar.gz 或 .tar.gz.enc）' }, { status: 400 });
      }
      if (file.size > MAX_UPLOAD_RESTORE_BYTES) {
        return Response.json({ ok: false, error: '上传的备份包体积超过 256MB 上限' }, { status: 413 });
      }
      const buf = Buffer.from(await file.arrayBuffer());
      const res = await restoreFromArchiveBuffer(buf, passphrase);
      const config = await getBackupConfigPublicView();
      return Response.json({ ok: true, ...res, config });
    }

    const body = (await request.json()) as { snapshotName?: string; passphrase?: string };
    if (!body.snapshotName) {
      return Response.json({ ok: false, error: '缺少要恢复的云端快照名称' }, { status: 400 });
    }
    const res = await restoreFromCloudSnapshot(body.snapshotName, body.passphrase);
    const config = await getBackupConfigPublicView();
    return Response.json({ ok: true, ...res, config });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '恢复备份失败' },
      { status: 400 }
    );
  }
};
