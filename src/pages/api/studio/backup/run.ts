import type { APIRoute } from 'astro';
import {
  getBackupConfigDecrypted,
  getBackupConfigPublicView,
} from '../../../../lib/backup/config-repo';
import {
  getBackupDataStats,
  runIncrementalBackup,
  runTextSnapshotBackup,
} from '../../../../lib/backup/engine';
import { createBackupProvider } from '../../../../lib/backup/providers';

export const POST: APIRoute = async ({ request }) => {
  let body: { action?: 'test' | 'incremental' | 'snapshot' } = {};
  try {
    body = await request.json();
  } catch {
    body = { action: 'snapshot' };
  }

  const action = body.action || 'snapshot';
  try {
    if (action === 'test') {
      const cfg = await getBackupConfigDecrypted();
      const provider = createBackupProvider(cfg);
      const res = await provider.testConnection();
      return Response.json({ ok: true, detail: res.detail });
    }

    if (action === 'incremental') {
      const result = await runIncrementalBackup({ trigger: 'manual' });
      const [config, stats] = await Promise.all([
        getBackupConfigPublicView(),
        getBackupDataStats(false),
      ]);
      return Response.json({ ok: true, result, config, stats });
    }

    const result = await runTextSnapshotBackup({ trigger: 'manual' });
    const [config, stats] = await Promise.all([
      getBackupConfigPublicView(),
      getBackupDataStats(false),
    ]);
    return Response.json({ ok: true, result, config, stats });
  } catch (err: unknown) {
    const config = await getBackupConfigPublicView();
    return Response.json(
      {
        ok: false,
        error: (err as Error)?.message || '备份操作执行失败',
        config,
      },
      { status: 400 }
    );
  }
};
