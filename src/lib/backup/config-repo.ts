import fs from 'node:fs/promises';
import { DATA_PATHS } from '../env';
import { atomicWriteJson, fileMutex } from '../storage/atomic';
import { decryptSecretStrict, encryptSecret, type EncryptedPayload } from '../storage/crypto';
import type {
  BackupConfigDecrypted,
  BackupConfigPublicView,
  BackupLogEntry,
  BackupProviderId,
  BackupScheduleFrequency,
  BackupSnapshotInfo,
  OAuthDriveCredentials,
} from './types';

const MAX_BACKUP_LOGS = 20;
const VALID_PROVIDERS = new Set<BackupProviderId>([
  'google_drive',
  'onedrive',
  'dropbox',
  's3',
  'webdav',
]);

interface StoredBackupConfig {
  version: 1;
  encrypted: EncryptedPayload;
  updatedAt: string;
}

function emptyOAuth(): OAuthDriveCredentials {
  return { clientId: '', clientSecret: '', refreshToken: '' };
}

export function createDefaultBackupConfig(): BackupConfigDecrypted {
  return {
    provider: 'google_drive',
    remoteBasePath: '/AnyMlog-Backup',
    autoIncremental: true,
    debounceSeconds: 60,
    scheduledSnapshot: true,
    scheduleFrequency: 'daily',
    scheduleTime: '03:00',
    keepSnapshots: 14,
    includeDrafts: false,
    encryptEnabled: false,
    encryptionPassphrase: '',
    googleDrive: emptyOAuth(),
    onedrive: emptyOAuth(),
    dropbox: emptyOAuth(),
    s3: {
      endpoint: '',
      region: 'auto',
      bucket: '',
      accessKeyId: '',
      secretAccessKey: '',
      forcePathStyle: true,
    },
    webdav: {
      endpoint: '',
      username: '',
      password: '',
    },
    snapshots: [],
    logs: [],
    updatedAt: new Date().toISOString(),
  };
}

function normalizeRemotePath(raw?: string): string {
  const clean = String(raw || '/AnyMlog-Backup')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/\/+$/, '');
  if (!clean || clean === '/') return '/AnyMlog-Backup';
  return clean.startsWith('/') ? clean : `/${clean}`;
}

function normalizeScheduleTime(raw?: string): string {
  const m = String(raw || '03:00').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '03:00';
  const hh = Math.max(0, Math.min(23, Number(m[1])));
  const mm = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function mergeWithDefaults(parsed: Partial<BackupConfigDecrypted>): BackupConfigDecrypted {
  const def = createDefaultBackupConfig();
  return {
    ...def,
    ...parsed,
    provider: VALID_PROVIDERS.has(parsed.provider as BackupProviderId)
      ? (parsed.provider as BackupProviderId)
      : def.provider,
    remoteBasePath: normalizeRemotePath(parsed.remoteBasePath),
    debounceSeconds: Math.max(10, Math.min(600, Math.trunc(Number(parsed.debounceSeconds ?? def.debounceSeconds)))),
    scheduleFrequency: parsed.scheduleFrequency === 'weekly' ? 'weekly' : 'daily',
    scheduleTime: normalizeScheduleTime(parsed.scheduleTime),
    keepSnapshots: Math.max(1, Math.min(90, Math.trunc(Number(parsed.keepSnapshots ?? def.keepSnapshots)))),
    includeDrafts: Boolean(parsed.includeDrafts),
    encryptEnabled: Boolean(parsed.encryptEnabled),
    googleDrive: { ...def.googleDrive, ...(parsed.googleDrive || {}) },
    onedrive: { ...def.onedrive, ...(parsed.onedrive || {}) },
    dropbox: { ...def.dropbox, ...(parsed.dropbox || {}) },
    s3: { ...def.s3, ...(parsed.s3 || {}) },
    webdav: { ...def.webdav, ...(parsed.webdav || {}) },
    snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots.slice(0, 60) : [],
    logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, MAX_BACKUP_LOGS) : [],
  };
}

async function readBackupConfigUnlocked(): Promise<BackupConfigDecrypted> {
  try {
    const raw = await fs.readFile(DATA_PATHS.backupConfigFile, 'utf-8');
    const stored = JSON.parse(raw) as StoredBackupConfig;
    const plain = decryptSecretStrict(stored.encrypted);
    if (!plain) {
      console.warn('[backup-config] Failed to decrypt backup.enc.json; returning default config');
      return createDefaultBackupConfig();
    }
    return mergeWithDefaults(JSON.parse(plain) as Partial<BackupConfigDecrypted>);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      console.warn('[backup-config] Read failed:', (err as Error)?.message || err);
    }
    return createDefaultBackupConfig();
  }
}

async function writeBackupConfigUnlocked(cfg: BackupConfigDecrypted): Promise<void> {
  const stamped: BackupConfigDecrypted = {
    ...cfg,
    updatedAt: new Date().toISOString(),
  };
  const payload: StoredBackupConfig = {
    version: 1,
    encrypted: encryptSecret(JSON.stringify(stamped)),
    updatedAt: stamped.updatedAt,
  };
  await atomicWriteJson(DATA_PATHS.backupConfigFile, payload);
}

export async function getBackupConfigDecrypted(): Promise<BackupConfigDecrypted> {
  return readBackupConfigUnlocked();
}

export function toBackupConfigPublicView(cfg: BackupConfigDecrypted): BackupConfigPublicView {
  return {
    provider: cfg.provider,
    remoteBasePath: cfg.remoteBasePath,
    autoIncremental: cfg.autoIncremental,
    debounceSeconds: cfg.debounceSeconds,
    scheduledSnapshot: cfg.scheduledSnapshot,
    scheduleFrequency: cfg.scheduleFrequency,
    scheduleTime: cfg.scheduleTime,
    keepSnapshots: cfg.keepSnapshots,
    includeDrafts: cfg.includeDrafts,
    encryptEnabled: cfg.encryptEnabled,
    hasEncryptionPassphrase: Boolean(cfg.encryptionPassphrase),
    googleDrive: {
      clientId: cfg.googleDrive.clientId,
      hasClientSecret: Boolean(cfg.googleDrive.clientSecret),
      connected: Boolean(cfg.googleDrive.refreshToken),
      accountEmail: cfg.googleDrive.accountEmail,
      accountName: cfg.googleDrive.accountName,
    },
    onedrive: {
      clientId: cfg.onedrive.clientId,
      hasClientSecret: Boolean(cfg.onedrive.clientSecret),
      connected: Boolean(cfg.onedrive.refreshToken),
      accountEmail: cfg.onedrive.accountEmail,
      accountName: cfg.onedrive.accountName,
    },
    dropbox: {
      clientId: cfg.dropbox.clientId,
      hasClientSecret: Boolean(cfg.dropbox.clientSecret),
      connected: Boolean(cfg.dropbox.refreshToken),
      accountEmail: cfg.dropbox.accountEmail,
      accountName: cfg.dropbox.accountName,
    },
    s3: {
      endpoint: cfg.s3.endpoint,
      region: cfg.s3.region,
      bucket: cfg.s3.bucket,
      accessKeyId: cfg.s3.accessKeyId,
      hasSecretAccessKey: Boolean(cfg.s3.secretAccessKey),
      forcePathStyle: cfg.s3.forcePathStyle,
      configured: Boolean(cfg.s3.endpoint && cfg.s3.bucket && cfg.s3.accessKeyId && cfg.s3.secretAccessKey),
    },
    webdav: {
      endpoint: cfg.webdav.endpoint,
      username: cfg.webdav.username,
      hasPassword: Boolean(cfg.webdav.password),
      configured: Boolean(cfg.webdav.endpoint && cfg.webdav.username && cfg.webdav.password),
    },
    lastSyncAt: cfg.lastSyncAt,
    lastSyncStatus: cfg.lastSyncStatus,
    lastSyncDurationMs: cfg.lastSyncDurationMs,
    lastSyncSummary: cfg.lastSyncSummary,
    snapshots: cfg.snapshots,
    logs: cfg.logs,
    updatedAt: cfg.updatedAt,
  };
}

export async function getBackupConfigPublicView(): Promise<BackupConfigPublicView> {
  const cfg = await readBackupConfigUnlocked();
  return toBackupConfigPublicView(cfg);
}

export interface BackupConfigPatch {
  provider?: BackupProviderId;
  remoteBasePath?: string;
  autoIncremental?: boolean;
  debounceSeconds?: number;
  scheduledSnapshot?: boolean;
  scheduleFrequency?: BackupScheduleFrequency;
  scheduleTime?: string;
  keepSnapshots?: number;
  includeDrafts?: boolean;
  encryptEnabled?: boolean;
  encryptionPassphrase?: string;
  googleDrive?: Partial<OAuthDriveCredentials>;
  onedrive?: Partial<OAuthDriveCredentials>;
  dropbox?: Partial<OAuthDriveCredentials>;
  s3?: Partial<BackupConfigDecrypted['s3']>;
  webdav?: Partial<BackupConfigDecrypted['webdav']>;
}

function preserveSecret(incoming: string | undefined, existing: string): string {
  if (incoming === undefined) return existing;
  const trimmed = incoming.trim();
  if (!trimmed || trimmed.includes('••••')) return existing;
  return trimmed;
}

export async function saveBackupConfig(patch: BackupConfigPatch): Promise<BackupConfigDecrypted> {
  return fileMutex.runExclusive(DATA_PATHS.backupConfigFile, async () => {
    const prev = await readBackupConfigUnlocked();
    const next: BackupConfigDecrypted = mergeWithDefaults({
      ...prev,
      ...(patch.provider !== undefined ? { provider: patch.provider } : {}),
      ...(patch.remoteBasePath !== undefined ? { remoteBasePath: patch.remoteBasePath } : {}),
      ...(patch.autoIncremental !== undefined ? { autoIncremental: Boolean(patch.autoIncremental) } : {}),
      ...(patch.debounceSeconds !== undefined ? { debounceSeconds: patch.debounceSeconds } : {}),
      ...(patch.scheduledSnapshot !== undefined ? { scheduledSnapshot: Boolean(patch.scheduledSnapshot) } : {}),
      ...(patch.scheduleFrequency !== undefined ? { scheduleFrequency: patch.scheduleFrequency } : {}),
      ...(patch.scheduleTime !== undefined ? { scheduleTime: patch.scheduleTime } : {}),
      ...(patch.keepSnapshots !== undefined ? { keepSnapshots: patch.keepSnapshots } : {}),
      ...(patch.includeDrafts !== undefined ? { includeDrafts: Boolean(patch.includeDrafts) } : {}),
      ...(patch.encryptEnabled !== undefined ? { encryptEnabled: Boolean(patch.encryptEnabled) } : {}),
      encryptionPassphrase: preserveSecret(patch.encryptionPassphrase, prev.encryptionPassphrase),
      googleDrive: patch.googleDrive
        ? {
            ...prev.googleDrive,
            ...(patch.googleDrive.clientId !== undefined ? { clientId: patch.googleDrive.clientId.trim() } : {}),
            clientSecret: preserveSecret(patch.googleDrive.clientSecret, prev.googleDrive.clientSecret),
            ...(patch.googleDrive.refreshToken !== undefined ? { refreshToken: patch.googleDrive.refreshToken } : {}),
            ...(patch.googleDrive.accessToken !== undefined ? { accessToken: patch.googleDrive.accessToken } : {}),
            ...(patch.googleDrive.accessTokenExpiresAt !== undefined
              ? { accessTokenExpiresAt: patch.googleDrive.accessTokenExpiresAt }
              : {}),
            ...(patch.googleDrive.accountEmail !== undefined ? { accountEmail: patch.googleDrive.accountEmail } : {}),
            ...(patch.googleDrive.accountName !== undefined ? { accountName: patch.googleDrive.accountName } : {}),
          }
        : prev.googleDrive,
      onedrive: patch.onedrive
        ? {
            ...prev.onedrive,
            ...(patch.onedrive.clientId !== undefined ? { clientId: patch.onedrive.clientId.trim() } : {}),
            clientSecret: preserveSecret(patch.onedrive.clientSecret, prev.onedrive.clientSecret),
            ...(patch.onedrive.refreshToken !== undefined ? { refreshToken: patch.onedrive.refreshToken } : {}),
            ...(patch.onedrive.accessToken !== undefined ? { accessToken: patch.onedrive.accessToken } : {}),
            ...(patch.onedrive.accessTokenExpiresAt !== undefined
              ? { accessTokenExpiresAt: patch.onedrive.accessTokenExpiresAt }
              : {}),
            ...(patch.onedrive.accountEmail !== undefined ? { accountEmail: patch.onedrive.accountEmail } : {}),
            ...(patch.onedrive.accountName !== undefined ? { accountName: patch.onedrive.accountName } : {}),
          }
        : prev.onedrive,
      dropbox: patch.dropbox
        ? {
            ...prev.dropbox,
            ...(patch.dropbox.clientId !== undefined ? { clientId: patch.dropbox.clientId.trim() } : {}),
            clientSecret: preserveSecret(patch.dropbox.clientSecret, prev.dropbox.clientSecret),
            ...(patch.dropbox.refreshToken !== undefined ? { refreshToken: patch.dropbox.refreshToken } : {}),
            ...(patch.dropbox.accessToken !== undefined ? { accessToken: patch.dropbox.accessToken } : {}),
            ...(patch.dropbox.accessTokenExpiresAt !== undefined
              ? { accessTokenExpiresAt: patch.dropbox.accessTokenExpiresAt }
              : {}),
            ...(patch.dropbox.accountEmail !== undefined ? { accountEmail: patch.dropbox.accountEmail } : {}),
            ...(patch.dropbox.accountName !== undefined ? { accountName: patch.dropbox.accountName } : {}),
          }
        : prev.dropbox,
      s3: patch.s3
        ? {
            ...prev.s3,
            ...(patch.s3.endpoint !== undefined ? { endpoint: patch.s3.endpoint.trim().replace(/\/+$/, '') } : {}),
            ...(patch.s3.region !== undefined ? { region: patch.s3.region.trim() || 'auto' } : {}),
            ...(patch.s3.bucket !== undefined ? { bucket: patch.s3.bucket.trim() } : {}),
            ...(patch.s3.accessKeyId !== undefined ? { accessKeyId: patch.s3.accessKeyId.trim() } : {}),
            secretAccessKey: preserveSecret(patch.s3.secretAccessKey, prev.s3.secretAccessKey),
            ...(patch.s3.forcePathStyle !== undefined ? { forcePathStyle: Boolean(patch.s3.forcePathStyle) } : {}),
          }
        : prev.s3,
      webdav: patch.webdav
        ? {
            ...prev.webdav,
            ...(patch.webdav.endpoint !== undefined
              ? { endpoint: patch.webdav.endpoint.trim().replace(/\/+$/, '') }
              : {}),
            ...(patch.webdav.username !== undefined ? { username: patch.webdav.username.trim() } : {}),
            password: preserveSecret(patch.webdav.password, prev.webdav.password),
          }
        : prev.webdav,
    });

    if (next.encryptEnabled && !next.encryptionPassphrase) {
      throw new Error('开启端到端加密时必须设置独立备份口令');
    }

    await writeBackupConfigUnlocked(next);
    return next;
  });
}

export async function disconnectOAuthProvider(
  provider: 'google_drive' | 'onedrive' | 'dropbox'
): Promise<BackupConfigDecrypted> {
  return fileMutex.runExclusive(DATA_PATHS.backupConfigFile, async () => {
    const prev = await readBackupConfigUnlocked();
    const key = provider === 'google_drive' ? 'googleDrive' : provider;
    const next: BackupConfigDecrypted = {
      ...prev,
      [key]: {
        ...prev[key],
        refreshToken: '',
        accessToken: undefined,
        accessTokenExpiresAt: undefined,
        accountEmail: undefined,
        accountName: undefined,
      },
    };
    await writeBackupConfigUnlocked(next);
    return next;
  });
}

export async function recordBackupRunResult(input: {
  log: Omit<BackupLogEntry, 'id' | 'timestamp'>;
  snapshots?: BackupSnapshotInfo[];
  lastSnapshotDateKey?: string;
}): Promise<BackupConfigDecrypted> {
  return fileMutex.runExclusive(DATA_PATHS.backupConfigFile, async () => {
    const prev = await readBackupConfigUnlocked();
    const nowIso = new Date().toISOString();
    const entry: BackupLogEntry = {
      ...input.log,
      id: `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowIso,
    };
    const next: BackupConfigDecrypted = {
      ...prev,
      lastSyncAt: nowIso,
      lastSyncStatus: entry.status,
      lastSyncDurationMs: entry.durationMs,
      lastSyncSummary: entry.summary,
      ...(input.lastSnapshotDateKey ? { lastSnapshotDateKey: input.lastSnapshotDateKey } : {}),
      ...(input.snapshots ? { snapshots: input.snapshots.slice(0, 60) } : {}),
      logs: [entry, ...prev.logs].slice(0, MAX_BACKUP_LOGS),
    };
    await writeBackupConfigUnlocked(next);
    return next;
  });
}
