import type { BackupConfigDecrypted, BackupStorageProvider } from '../types';
import {
  DropboxBackupProvider,
  GoogleDriveBackupProvider,
  OneDriveBackupProvider,
} from './oauth-drives';
import { S3BackupProvider, WebDavBackupProvider } from './s3-webdav';

export function isBackupProviderConfigured(cfg: BackupConfigDecrypted): boolean {
  switch (cfg.provider) {
    case 'google_drive':
      return Boolean(cfg.googleDrive.clientId && cfg.googleDrive.clientSecret && cfg.googleDrive.refreshToken);
    case 'onedrive':
      return Boolean(cfg.onedrive.clientId && cfg.onedrive.clientSecret && cfg.onedrive.refreshToken);
    case 'dropbox':
      return Boolean(cfg.dropbox.clientId && cfg.dropbox.clientSecret && cfg.dropbox.refreshToken);
    case 's3':
      return Boolean(cfg.s3.endpoint && cfg.s3.bucket && cfg.s3.accessKeyId && cfg.s3.secretAccessKey);
    case 'webdav':
      return Boolean(cfg.webdav.endpoint && cfg.webdav.username && cfg.webdav.password);
    default:
      return false;
  }
}

export function createBackupProvider(
  cfg: BackupConfigDecrypted,
  fetchImpl: typeof fetch = fetch
): BackupStorageProvider {
  switch (cfg.provider) {
    case 'google_drive':
      return new GoogleDriveBackupProvider(cfg.googleDrive, cfg.remoteBasePath, fetchImpl);
    case 'onedrive':
      return new OneDriveBackupProvider(cfg.onedrive, cfg.remoteBasePath, fetchImpl);
    case 'dropbox':
      return new DropboxBackupProvider(cfg.dropbox, cfg.remoteBasePath, fetchImpl);
    case 's3':
      return new S3BackupProvider(cfg.s3, cfg.remoteBasePath, fetchImpl);
    case 'webdav':
      return new WebDavBackupProvider(cfg.webdav, cfg.remoteBasePath, fetchImpl);
    default:
      throw new Error(`不支持的备份存储目标：${String(cfg.provider)}`);
  }
}
