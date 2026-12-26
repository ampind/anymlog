import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_PATHS } from '../env';
import { atomicWriteFile, atomicWriteJson, registerAtomicWriteListener } from '../storage/atomic';
import { indexEngine } from '../storage/index-engine';
import { toSiteDateParts } from '../storage/posts-repo';
import {
  decryptBackupBuffer,
  encryptBackupBuffer,
  isEncryptedBackupBuffer,
  packTarGz,
  unpackTarGz,
  type ArchiveEntry,
} from './archive-crypto';
import {
  getBackupConfigDecrypted,
  recordBackupRunResult,
} from './config-repo';
import { createBackupProvider, isBackupProviderConfigured } from './providers';
import type {
  BackupConfigDecrypted,
  BackupManifest,
  BackupSnapshotInfo,
  BackupStorageProvider,
} from './types';

export interface ScannedDataFile {
  relPath: string;
  absPath: string;
  size: number;
  mtimeMs: number;
}

const IGNORED_BASENAMES = new Set(['.DS_Store', '.backup-manifest.json', 'backup.enc.json']);

export async function scanDataFiles(opts: {
  includeDrafts: boolean;
  includeMedia: boolean;
}): Promise<ScannedDataFile[]> {
  const root = path.resolve(DATA_PATHS.root);
  const results: ScannedDataFile[] = [];

  async function walk(dir: string, relPrefix: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (IGNORED_BASENAMES.has(ent.name)) continue;
      if (ent.name.startsWith('.restore-safety-') || ent.name.endsWith('.tmp')) continue;

      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        if (rel === 'drafts' && !opts.includeDrafts) continue;
        if (rel === 'media' && !opts.includeMedia) continue;
        await walk(path.join(dir, ent.name), rel);
      } else if (ent.isFile()) {
        const abs = path.join(dir, ent.name);
        const st = await fs.stat(abs);
        results.push({ relPath: rel, absPath: abs, size: st.size, mtimeMs: st.mtimeMs });
      }
    }
  }

  await walk(root, '');
  results.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return results;
}

export async function getBackupDataStats(includeDrafts = false): Promise<{
  postCount: number;
  mediaCount: number;
  totalBytes: number;
}> {
  const files = await scanDataFiles({ includeDrafts, includeMedia: true });
  let postCount = 0;
  let mediaCount = 0;
  let totalBytes = 0;
  for (const f of files) {
    totalBytes += f.size;
    if (f.relPath.startsWith('posts/') && f.relPath.endsWith('.md')) postCount += 1;
    if (f.relPath.startsWith('media/')) mediaCount += 1;
  }
  return { postCount, mediaCount, totalBytes };
}

async function readManifest(): Promise<BackupManifest | null> {
  try {
    const raw = await fs.readFile(DATA_PATHS.backupManifestFile, 'utf-8');
    return JSON.parse(raw) as BackupManifest;
  } catch {
    return null;
  }
}

async function writeManifest(manifest: BackupManifest): Promise<void> {
  await atomicWriteJson(DATA_PATHS.backupManifestFile, manifest);
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export async function runIncrementalBackup(opts?: {
  trigger?: 'auto-incremental' | 'scheduled-snapshot' | 'manual';
  providerOverride?: BackupStorageProvider;
  configOverride?: BackupConfigDecrypted;
}): Promise<{
  uploadedCount: number;
  skippedCount: number;
  bytesTransferred: number;
  durationMs: number;
}> {
  const startedAt = Date.now();
  const cfg = opts?.configOverride || (await getBackupConfigDecrypted());
  if (!opts?.providerOverride && !isBackupProviderConfigured(cfg)) {
    throw new Error('当前存储目标尚未完成连接配置或账号关联');
  }
  if (cfg.encryptEnabled && !cfg.encryptionPassphrase) {
    throw new Error('已开启端到端加密但未设置备份口令');
  }

  const provider = opts?.providerOverride || createBackupProvider(cfg);
  const trigger = opts?.trigger || 'manual';

  try {
    const prevManifest = await readManifest();
    const canReuseManifest =
      prevManifest &&
      prevManifest.provider === cfg.provider &&
      prevManifest.remoteBasePath === cfg.remoteBasePath;

    const prevFiles = canReuseManifest ? prevManifest.files : {};
    const nextFiles: BackupManifest['files'] = {};
    const scanned = await scanDataFiles({
      includeDrafts: cfg.includeDrafts,
      includeMedia: true,
    });

    let uploadedCount = 0;
    let skippedCount = 0;
    let bytesTransferred = 0;

    for (const file of scanned) {
      const prev = prevFiles[file.relPath];
      const fastUnchanged =
        prev &&
        prev.size === file.size &&
        Math.abs(prev.mtimeMs - file.mtimeMs) < 2 &&
        prev.encrypted === cfg.encryptEnabled;

      if (fastUnchanged) {
        nextFiles[file.relPath] = prev;
        skippedCount += 1;
        continue;
      }

      const rawBuf = await fs.readFile(file.absPath);
      const hash = sha256Buffer(rawBuf);
      if (prev && prev.sha256 === hash && prev.encrypted === cfg.encryptEnabled) {
        nextFiles[file.relPath] = { ...prev, size: file.size, mtimeMs: file.mtimeMs };
        skippedCount += 1;
        continue;
      }

      const payload = cfg.encryptEnabled
        ? encryptBackupBuffer(rawBuf, cfg.encryptionPassphrase)
        : rawBuf;
      const remoteRelPath = cfg.encryptEnabled ? `mirror/${file.relPath}.enc` : `mirror/${file.relPath}`;
      await provider.uploadFile(remoteRelPath, payload);

      uploadedCount += 1;
      bytesTransferred += payload.byteLength;
      nextFiles[file.relPath] = {
        relPath: file.relPath,
        size: file.size,
        mtimeMs: file.mtimeMs,
        sha256: hash,
        encrypted: cfg.encryptEnabled,
        remoteRelPath,
      };
    }

    const nextManifest: BackupManifest = {
      version: 1,
      provider: cfg.provider,
      remoteBasePath: cfg.remoteBasePath,
      updatedAt: new Date().toISOString(),
      files: nextFiles,
    };
    await writeManifest(nextManifest);

    const durationMs = Date.now() - startedAt;
    const summary =
      uploadedCount > 0
        ? `增量同步完成：上传 ${uploadedCount} 个变更文件，跳过 ${skippedCount} 个未改动文件`
        : `已是最新状态（共核对 ${skippedCount} 个文件，无变更）`;

    if (!opts?.configOverride) {
      await recordBackupRunResult({
        log: {
          trigger,
          provider: cfg.provider,
          status: 'ok',
          uploadedCount,
          bytesTransferred,
          durationMs,
          summary,
        },
      });
    }

    return { uploadedCount, skippedCount, bytesTransferred, durationMs };
  } catch (err: unknown) {
    const durationMs = Date.now() - startedAt;
    const msg = (err as Error)?.message || '增量备份失败';
    if (!opts?.configOverride) {
      await recordBackupRunResult({
        log: {
          trigger,
          provider: cfg.provider,
          status: 'error',
          uploadedCount: 0,
          bytesTransferred: 0,
          durationMs,
          summary: msg.slice(0, 160),
        },
      });
    }
    throw err;
  }
}

export async function runTextSnapshotBackup(opts?: {
  trigger?: 'scheduled-snapshot' | 'manual';
  providerOverride?: BackupStorageProvider;
  configOverride?: BackupConfigDecrypted;
}): Promise<{ snapshot: BackupSnapshotInfo; durationMs: number }> {
  const startedAt = Date.now();
  const cfg = opts?.configOverride || (await getBackupConfigDecrypted());
  if (!opts?.providerOverride && !isBackupProviderConfigured(cfg)) {
    throw new Error('当前存储目标尚未完成连接配置或账号关联');
  }
  const provider = opts?.providerOverride || createBackupProvider(cfg);
  const trigger = opts?.trigger || 'manual';

  // Run incremental mirror first so media & latest files are synced too
  await runIncrementalBackup({
    trigger,
    providerOverride: provider,
    configOverride: cfg,
  });

  const textFiles = await scanDataFiles({
    includeDrafts: cfg.includeDrafts,
    includeMedia: false,
  });
  const entries: ArchiveEntry[] = [];
  for (const f of textFiles) {
    entries.push({
      relPath: f.relPath,
      data: await fs.readFile(f.absPath),
      mtimeMs: f.mtimeMs,
    });
  }

  const tarGz = packTarGz(entries);
  const payload = cfg.encryptEnabled
    ? encryptBackupBuffer(tarGz, cfg.encryptionPassphrase)
    : tarGz;

  const nowIso = new Date().toISOString();
  const parts = toSiteDateParts(nowIso);
  const ext = cfg.encryptEnabled ? '.tar.gz.enc' : '.tar.gz';
  const snapshotName = `anymlog-text-${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${ext}`;
  await provider.uploadFile(`snapshots/${snapshotName}`, payload, 'application/gzip');

  const snapshot: BackupSnapshotInfo = {
    name: snapshotName,
    createdAt: nowIso,
    sizeBytes: payload.byteLength,
    encrypted: cfg.encryptEnabled,
    kind: 'text-snapshot',
  };

  // Prune old snapshots beyond keepSnapshots
  const merged = [snapshot, ...cfg.snapshots.filter((s) => s.name !== snapshotName)];
  const kept = merged.slice(0, cfg.keepSnapshots);
  const stale = merged.slice(cfg.keepSnapshots);
  for (const old of stale) {
    try {
      await provider.deleteFile(`snapshots/${old.name}`);
    } catch (err) {
      console.warn('[backup] Prune stale snapshot skipped:', old.name, (err as Error)?.message || err);
    }
  }

  const durationMs = Date.now() - startedAt;
  if (!opts?.configOverride) {
    await recordBackupRunResult({
      log: {
        trigger,
        provider: cfg.provider,
        status: 'ok',
        uploadedCount: entries.length + 1,
        bytesTransferred: payload.byteLength,
        durationMs,
        summary: `已生成文字与配置历史快照 ${snapshotName}（${entries.length} 个文件）`,
      },
      snapshots: kept,
      lastSnapshotDateKey: `${parts.year}-${parts.month}-${parts.day}`,
    });
  }

  return { snapshot, durationMs };
}

export async function buildLocalFullBackupArchive(opts?: {
  includeDrafts?: boolean;
  encrypt?: boolean;
  passphrase?: string;
}): Promise<{ fileName: string; buffer: Buffer; fileCount: number }> {
  const cfg = await getBackupConfigDecrypted();
  const includeDrafts = opts?.includeDrafts ?? cfg.includeDrafts;
  const encrypt = opts?.encrypt ?? cfg.encryptEnabled;
  const passphrase = opts?.passphrase ?? cfg.encryptionPassphrase;

  const files = await scanDataFiles({ includeDrafts, includeMedia: true });
  const entries: ArchiveEntry[] = [];
  for (const f of files) {
    entries.push({
      relPath: f.relPath,
      data: await fs.readFile(f.absPath),
      mtimeMs: f.mtimeMs,
    });
  }

  const rawTarGz = packTarGz(entries);
  const buffer = encrypt ? encryptBackupBuffer(rawTarGz, passphrase) : rawTarGz;
  const parts = toSiteDateParts(new Date().toISOString());
  const ext = encrypt ? '.tar.gz.enc' : '.tar.gz';
  const fileName = `anymlog-full-${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${ext}`;
  return { fileName, buffer, fileCount: entries.length };
}

export async function restoreFromArchiveBuffer(
  rawBuffer: Buffer,
  passphrase?: string
): Promise<{ restoredCount: number; safetyBackupFile: string }> {
  const startedAt = Date.now();
  const cfg = await getBackupConfigDecrypted();
  const gzBuffer = isEncryptedBackupBuffer(rawBuffer)
    ? decryptBackupBuffer(rawBuffer, passphrase || cfg.encryptionPassphrase)
    : rawBuffer;

  const entries = unpackTarGz(gzBuffer);
  if (entries.length === 0) {
    throw new Error('备份包内容为空，已取消恢复');
  }

  // Save a local safety rollback archive before overwriting any data files
  const safetyFiles = await scanDataFiles({ includeDrafts: false, includeMedia: false });
  const safetyEntries: ArchiveEntry[] = [];
  for (const f of safetyFiles) {
    safetyEntries.push({ relPath: f.relPath, data: await fs.readFile(f.absPath), mtimeMs: f.mtimeMs });
  }
  const safetyFileName = `.restore-safety-${Date.now()}.tar.gz`;
  await atomicWriteFile(path.join(DATA_PATHS.root, safetyFileName), packTarGz(safetyEntries));

  const rootDir = path.resolve(DATA_PATHS.root);
  let restoredCount = 0;
  for (const entry of entries) {
    if (entry.relPath === 'config/backup.enc.json' || entry.relPath === 'config/.backup-manifest.json') {
      continue;
    }
    const targetPath = path.resolve(rootDir, entry.relPath);
    if (!targetPath.startsWith(rootDir + path.sep)) {
      throw new Error(`恢复路径越界：${entry.relPath}`);
    }
    await atomicWriteFile(targetPath, entry.data);
    restoredCount += 1;
  }

  await indexEngine.rebuildAll();

  await recordBackupRunResult({
    log: {
      trigger: 'restore',
      provider: 'local',
      status: 'ok',
      uploadedCount: restoredCount,
      bytesTransferred: rawBuffer.byteLength,
      durationMs: Date.now() - startedAt,
      summary: `已成功恢复 ${restoredCount} 个文件（本地安全回滚副本：${safetyFileName}）`,
    },
  });

  return { restoredCount, safetyBackupFile: safetyFileName };
}

export async function restoreFromCloudSnapshot(
  snapshotName: string,
  passphrase?: string,
  providerOverride?: BackupStorageProvider
): Promise<{ restoredCount: number; safetyBackupFile: string }> {
  const cleanName = path.basename(String(snapshotName || '').trim());
  if (!cleanName || cleanName !== snapshotName) {
    throw new Error('无效的快照文件名');
  }
  const cfg = await getBackupConfigDecrypted();
  const provider = providerOverride || createBackupProvider(cfg);
  const buf = await provider.downloadFile(`snapshots/${cleanName}`);
  return restoreFromArchiveBuffer(buf, passphrase);
}

// --- Dual-trigger scheduler: Debounced event-driven incremental + In-process timed snapshot ---

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
let runningSync = false;
let pendingRerun = false;
let retryCount = 0;
let schedulerInterval: ReturnType<typeof setInterval> | null = null;

async function executeAutoIncrementalLoop(): Promise<void> {
  if (runningSync) {
    pendingRerun = true;
    return;
  }
  runningSync = true;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (maxWaitTimer) {
    clearTimeout(maxWaitTimer);
    maxWaitTimer = null;
  }

  try {
    const cfg = await getBackupConfigDecrypted();
    if (cfg.autoIncremental && isBackupProviderConfigured(cfg)) {
      await runIncrementalBackup({ trigger: 'auto-incremental' });
      retryCount = 0;
    }
  } catch (err) {
    console.warn('[backup-scheduler] Auto incremental backup failed:', (err as Error)?.message || err);
    if (retryCount < 3) {
      const delayMs = [60_000, 5 * 60_000, 15 * 60_000][retryCount] || 15 * 60_000;
      retryCount += 1;
      debounceTimer = setTimeout(() => void executeAutoIncrementalLoop(), delayMs);
    }
  } finally {
    runningSync = false;
    if (pendingRerun) {
      pendingRerun = false;
      markBackupDirty('pending-changes');
    }
  }
}

export function markBackupDirty(_reason = 'data-change'): void {
  if (process.env.DISABLE_FS_WATCH === '1' || process.env.NODE_ENV === 'test') {
    return;
  }
  void getBackupConfigDecrypted()
    .then((cfg) => {
      if (!cfg.autoIncremental || !isBackupProviderConfigured(cfg)) return;
      const delayMs = Math.max(10_000, cfg.debounceSeconds * 1000);
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => void executeAutoIncrementalLoop(), delayMs);
      if (!maxWaitTimer) {
        maxWaitTimer = setTimeout(() => void executeAutoIncrementalLoop(), 5 * 60_000);
      }
    })
    .catch((err) => console.warn('[backup-scheduler] markBackupDirty skipped:', (err as Error)?.message || err));
}

let writeHookRegistered = false;

export function ensureBackupSchedulerStarted(): void {
  if (process.env.DISABLE_FS_WATCH === '1' || process.env.NODE_ENV === 'test') {
    return;
  }
  if (!writeHookRegistered) {
    writeHookRegistered = true;
    registerAtomicWriteListener((resolvedPath) => {
      const root = path.resolve(DATA_PATHS.root);
      if (!resolvedPath.startsWith(root + path.sep)) return;
      const rel = path.relative(root, resolvedPath).split(path.sep).join('/');
      if (
        rel === 'config/backup.enc.json' ||
        rel === 'config/.backup-manifest.json' ||
        rel.startsWith('.restore-safety-') ||
        rel.startsWith('drafts/')
      ) {
        return;
      }
      markBackupDirty(rel);
    });
  }
  if (schedulerInterval) {
    return;
  }
  schedulerInterval = setInterval(() => {
    void (async () => {
      try {
        const cfg = await getBackupConfigDecrypted();
        if (!cfg.scheduledSnapshot || !isBackupProviderConfigured(cfg)) return;
        const now = new Date();
        const parts = toSiteDateParts(now.toISOString());
        const todayKey = `${parts.year}-${parts.month}-${parts.day}`;
        if (cfg.lastSnapshotDateKey === todayKey) return;

        if (cfg.scheduleFrequency === 'weekly') {
          const weekday = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))).getUTCDay();
          if (weekday !== 0) return; // Run weekly snapshots on Sunday
        }

        const nowHm = `${parts.hour}:${parts.minute}`;
        if (nowHm >= cfg.scheduleTime) {
          await runTextSnapshotBackup({ trigger: 'scheduled-snapshot' });
        }
      } catch (err) {
        console.warn('[backup-scheduler] Timed snapshot check failed:', (err as Error)?.message || err);
      }
    })();
  }, 60_000);
  if (typeof schedulerInterval.unref === 'function') {
    schedulerInterval.unref();
  }
}
