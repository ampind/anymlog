import type { APIRoute } from 'astro';
import { getPublicSiteUrl } from '../../../../lib/env';
import {
  getBackupConfigPublicView,
  saveBackupConfig,
  toBackupConfigPublicView,
  type BackupConfigPatch,
} from '../../../../lib/backup/config-repo';
import { getBackupDataStats } from '../../../../lib/backup/engine';
import { resolveSiteTimeZone } from '../../../../lib/storage/posts-repo';

export const GET: APIRoute = async ({ url }) => {
  const [config, stats] = await Promise.all([
    getBackupConfigPublicView(),
    getBackupDataStats(false),
  ]);
  const origin = getPublicSiteUrl(url);
  return Response.json({
    ok: true,
    config,
    stats,
    callbackUrl: `${origin}/api/studio/backup/oauth/callback`,
    timeZone: resolveSiteTimeZone(),
  });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as BackupConfigPatch;
    const saved = await saveBackupConfig(body);
    return Response.json({
      ok: true,
      config: toBackupConfigPublicView(saved),
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '保存备份配置失败' },
      { status: 400 }
    );
  }
};
