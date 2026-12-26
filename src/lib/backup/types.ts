export type BackupProviderId = 'google_drive' | 'onedrive' | 'dropbox' | 's3' | 'webdav';

export type BackupScheduleFrequency = 'daily' | 'weekly';

export interface OAuthDriveCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accessToken?: string;
  accessTokenExpiresAt?: number;
  accountEmail?: string;
  accountName?: string;
}

export interface S3BackupCredentials {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export interface WebDavBackupCredentials {
  endpoint: string;
  username: string;
  password: string;
}

export interface BackupSnapshotInfo {
  name: string;
  createdAt: string;
  sizeBytes: number;
  encrypted: boolean;
  kind: 'text-snapshot' | 'full-archive';
}

export interface BackupLogEntry {
  id: string;
  timestamp: string;
  trigger: 'auto-incremental' | 'scheduled-snapshot' | 'manual' | 'restore';
  provider: BackupProviderId | 'local';
  status: 'ok' | 'error';
  uploadedCount: number;
  bytesTransferred: number;
  durationMs: number;
  summary: string;
}

export interface BackupConfigDecrypted {
  provider: BackupProviderId;
  remoteBasePath: string;
  autoIncremental: boolean;
  debounceSeconds: number;
  scheduledSnapshot: boolean;
  scheduleFrequency: BackupScheduleFrequency;
  scheduleTime: string; // HH:mm in site timezone, e.g. "03:00"
  keepSnapshots: number;
  includeDrafts: boolean;
  encryptEnabled: boolean;
  encryptionPassphrase: string;
  googleDrive: OAuthDriveCredentials;
  onedrive: OAuthDriveCredentials;
  dropbox: OAuthDriveCredentials;
  s3: S3BackupCredentials;
  webdav: WebDavBackupCredentials;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncDurationMs?: number;
  lastSyncSummary?: string;
  lastSnapshotDateKey?: string;
  snapshots: BackupSnapshotInfo[];
  logs: BackupLogEntry[];
  updatedAt: string;
}

export interface BackupConfigPublicView {
  provider: BackupProviderId;
  remoteBasePath: string;
  autoIncremental: boolean;
  debounceSeconds: number;
  scheduledSnapshot: boolean;
  scheduleFrequency: BackupScheduleFrequency;
  scheduleTime: string;
  keepSnapshots: number;
  includeDrafts: boolean;
  encryptEnabled: boolean;
  hasEncryptionPassphrase: boolean;
  googleDrive: {
    clientId: string;
    hasClientSecret: boolean;
    connected: boolean;
    accountEmail?: string;
    accountName?: string;
  };
  onedrive: {
    clientId: string;
    hasClientSecret: boolean;
    connected: boolean;
    accountEmail?: string;
    accountName?: string;
  };
  dropbox: {
    clientId: string;
    hasClientSecret: boolean;
    connected: boolean;
    accountEmail?: string;
    accountName?: string;
  };
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    hasSecretAccessKey: boolean;
    forcePathStyle: boolean;
    configured: boolean;
  };
  webdav: {
    endpoint: string;
    username: string;
    hasPassword: boolean;
    configured: boolean;
  };
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error';
  lastSyncDurationMs?: number;
  lastSyncSummary?: string;
  snapshots: BackupSnapshotInfo[];
  logs: BackupLogEntry[];
  updatedAt: string;
}

export interface BackupManifestEntry {
  relPath: string;
  size: number;
  mtimeMs: number;
  sha256: string;
  encrypted: boolean;
  remoteRelPath: string;
}

export interface BackupManifest {
  version: 1;
  provider: BackupProviderId;
  remoteBasePath: string;
  updatedAt: string;
  files: Record<string, BackupManifestEntry>;
}

export interface BackupStorageProvider {
  id: BackupProviderId;
  testConnection(): Promise<{ ok: true; detail: string }>;
  uploadFile(remoteRelPath: string, data: Buffer, contentType?: string): Promise<void>;
  downloadFile(remoteRelPath: string): Promise<Buffer>;
  listFiles(remoteDirRelPath: string): Promise<Array<{ name: string; size?: number }>>;
  deleteFile(remoteRelPath: string): Promise<void>;
}
