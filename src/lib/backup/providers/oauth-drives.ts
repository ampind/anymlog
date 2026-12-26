import type { BackupStorageProvider, OAuthDriveCredentials } from '../types';
import {
  joinCleanPath,
  readShortErrorDetail,
  refreshAccessToken,
} from './oauth-core';

export {
  buildOAuthAuthorizeUrl,
  exchangeOAuthCodeAndPersist,
  verifyBackupOAuthState,
  type OAuthBackupProviderId,
} from './oauth-core';

export class GoogleDriveBackupProvider implements BackupStorageProvider {
  readonly id = 'google_drive' as const;
  private folderIdCache = new Map<string, string>();

  constructor(
    private readonly creds: OAuthDriveCredentials,
    private readonly remoteBasePath: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  private async token(): Promise<string> {
    return refreshAccessToken('google_drive', this.creds, this.fetchImpl);
  }

  private async ensureFolderPath(dirPath: string): Promise<string> {
    const segments = dirPath.split('/').filter(Boolean);
    let parentId = 'root';
    let acc = '';
    const tok = await this.token();

    for (const seg of segments) {
      acc = `${acc}/${seg}`;
      const cached = this.folderIdCache.get(acc);
      if (cached) {
        parentId = cached;
        continue;
      }
      const q = `name='${seg.replace(/'/g, "\\'")}' and '${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
      const findUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)`;
      const findRes = await this.fetchImpl(findUrl, { headers: { Authorization: `Bearer ${tok}` } });
      if (!findRes.ok) throw new Error(`Google Drive 查询目录失败 (HTTP ${findRes.status})`);
      const found = (await findRes.json()) as { files?: Array<{ id: string }> };
      if (found.files && found.files.length > 0) {
        parentId = found.files[0].id;
      } else {
        const createRes = await this.fetchImpl('https://www.googleapis.com/drive/v3/files', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: seg,
            mimeType: 'application/vnd.google-apps.folder',
            parents: [parentId],
          }),
        });
        if (!createRes.ok) throw new Error(`Google Drive 创建目录失败 (HTTP ${createRes.status})`);
        const created = (await createRes.json()) as { id: string };
        parentId = created.id;
      }
      this.folderIdCache.set(acc, parentId);
    }
    return parentId;
  }

  private async findFileId(remoteRelPath: string): Promise<{ fileId: string | null; parentId: string; name: string }> {
    const full = joinCleanPath(this.remoteBasePath, remoteRelPath);
    const parts = full.split('/').filter(Boolean);
    const name = parts.pop() || 'file';
    const parentId = await this.ensureFolderPath(parts.join('/'));
    const tok = await this.token();
    const q = `name='${name.replace(/'/g, "\\'")}' and '${parentId}' in parents and trashed=false`;
    const res = await this.fetchImpl(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,size)`,
      { headers: { Authorization: `Bearer ${tok}` } }
    );
    if (!res.ok) throw new Error(`Google Drive 查找文件失败 (HTTP ${res.status})`);
    const json = (await res.json()) as { files?: Array<{ id: string }> };
    return { fileId: json.files?.[0]?.id || null, parentId, name };
  }

  async testConnection(): Promise<{ ok: true; detail: string }> {
    const tok = await this.token();
    // Use `drive/v3/files?pageSize=1` instead of `drive/v3/about` because `drive.file` scope
    // intentionally restricts `about.get` while fully permitting app-scoped `files.list`.
    const res = await this.fetchImpl('https://www.googleapis.com/drive/v3/files?pageSize=1&fields=files(id,name)', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (!res.ok) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`Google Drive 连接测试失败 (HTTP ${res.status})${detail}`);
    }
    return { ok: true, detail: `Google Drive（${this.creds.accountEmail || '已关联账号'}）连接正常` };
  }

  async uploadFile(remoteRelPath: string, data: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    const { fileId, parentId, name } = await this.findFileId(remoteRelPath);
    const tok = await this.token();
    const boundary = `anymlog_${Date.now().toString(36)}`;
    const metadata = fileId ? { name } : { name, parents: [parentId] };
    const head = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      'utf-8'
    );
    const tail = Buffer.from(`\r\n--${boundary}--`, 'utf-8');
    const body = Buffer.concat([head, data, tail]);

    const url = fileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
    const res = await this.fetchImpl(url, {
      method: fileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${tok}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: new Uint8Array(body),
    });
    if (!res.ok) throw new Error(`Google Drive 上传失败 (${remoteRelPath}, HTTP ${res.status})`);
  }

  async downloadFile(remoteRelPath: string): Promise<Buffer> {
    const { fileId } = await this.findFileId(remoteRelPath);
    if (!fileId) throw new Error(`Google Drive 未找到文件：${remoteRelPath}`);
    const tok = await this.token();
    const res = await this.fetchImpl(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (!res.ok) throw new Error(`Google Drive 下载失败 (HTTP ${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async listFiles(remoteDirRelPath: string): Promise<Array<{ name: string; size?: number }>> {
    const full = joinCleanPath(this.remoteBasePath, remoteDirRelPath);
    const folderId = await this.ensureFolderPath(full);
    const tok = await this.token();
    const q = `'${folderId}' in parents and mimeType!='application/vnd.google-apps.folder' and trashed=false`;
    const res = await this.fetchImpl(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(name,size)&pageSize=100`,
      { headers: { Authorization: `Bearer ${tok}` } }
    );
    if (!res.ok) throw new Error(`Google Drive 列举目录失败 (HTTP ${res.status})`);
    const json = (await res.json()) as { files?: Array<{ name: string; size?: string }> };
    return (json.files || []).map((f) => ({ name: f.name, size: f.size ? Number(f.size) : undefined }));
  }

  async deleteFile(remoteRelPath: string): Promise<void> {
    const { fileId } = await this.findFileId(remoteRelPath);
    if (!fileId) return;
    const tok = await this.token();
    const res = await this.fetchImpl(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Google Drive 删除失败 (HTTP ${res.status})`);
    }
  }
}

function encodeDropboxApiArg(payload: Record<string, unknown>): string {
  // Dropbox requires HTTP header `Dropbox-API-Arg` to be strictly 7-bit ASCII
  return JSON.stringify(payload).replace(/[\u007f-\uffff]/g, (ch) =>
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

const ONEDRIVE_SIMPLE_UPLOAD_LIMIT = 4 * 1024 * 1024; // 4MB Graph simple upload limit
const ONEDRIVE_CHUNK_SIZE = 3_932_160; // 3.75MB (multiple of 320 KiB required by Graph)

export class OneDriveBackupProvider implements BackupStorageProvider {
  readonly id = 'onedrive' as const;
  private useAppRoot = false;

  constructor(
    private readonly creds: OAuthDriveCredentials,
    private readonly remoteBasePath: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  private async token(): Promise<string> {
    return refreshAccessToken('onedrive', this.creds, this.fetchImpl);
  }

  private itemEndpoint(remoteRelPath: string, suffix: string): string {
    const clean = joinCleanPath(this.remoteBasePath, remoteRelPath).replace(/^\/+/, '');
    const encoded = clean.split('/').map(encodeURIComponent).join('/');
    const base = this.useAppRoot
      ? 'https://graph.microsoft.com/v1.0/me/drive/special/approot'
      : 'https://graph.microsoft.com/v1.0/me/drive/root';
    return `${base}:/${encoded}:${suffix}`;
  }

  async testConnection(): Promise<{ ok: true; detail: string }> {
    const tok = await this.token();
    const rootRes = await this.fetchImpl('https://graph.microsoft.com/v1.0/me/drive/root?$select=id,name', {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (rootRes.ok) {
      this.useAppRoot = false;
      return { ok: true, detail: `OneDrive（${this.creds.accountEmail || '已关联账号'}）连接正常` };
    }
    // Fallback to AppFolder root when user configured `Files.ReadWrite.AppFolder`
    if (rootRes.status === 403 || rootRes.status === 404) {
      const appRes = await this.fetchImpl('https://graph.microsoft.com/v1.0/me/drive/special/approot?$select=id,name', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (appRes.ok) {
        this.useAppRoot = true;
        return { ok: true, detail: `OneDrive AppFolder（${this.creds.accountEmail || '已关联账号'}）连接正常` };
      }
      const appDetail = await readShortErrorDetail(appRes);
      throw new Error(`OneDrive 连接测试失败 (HTTP ${appRes.status})${appDetail}`);
    }
    const detail = await readShortErrorDetail(rootRes);
    throw new Error(`OneDrive 连接测试失败 (HTTP ${rootRes.status})${detail}`);
  }

  async uploadFile(remoteRelPath: string, data: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    const tok = await this.token();
    if (data.byteLength <= ONEDRIVE_SIMPLE_UPLOAD_LIMIT) {
      const res = await this.fetchImpl(this.itemEndpoint(remoteRelPath, '/content'), {
        method: 'PUT',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': contentType },
        body: new Uint8Array(data),
      });
      if (!res.ok) {
        const detail = await readShortErrorDetail(res);
        throw new Error(`OneDrive 上传失败 (${remoteRelPath}, HTTP ${res.status})${detail}`);
      }
      return;
    }

    // Files > 4MB require Microsoft Graph upload session chunking
    const sessionRes = await this.fetchImpl(this.itemEndpoint(remoteRelPath, '/createUploadSession'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }),
    });
    if (!sessionRes.ok) {
      const detail = await readShortErrorDetail(sessionRes);
      throw new Error(`OneDrive 创建分片上传会话失败 (HTTP ${sessionRes.status})${detail}`);
    }
    const { uploadUrl } = (await sessionRes.json()) as { uploadUrl?: string };
    if (!uploadUrl) throw new Error('OneDrive 未返回分片上传地址');

    const total = data.byteLength;
    for (let start = 0; start < total; start += ONEDRIVE_CHUNK_SIZE) {
      const end = Math.min(total, start + ONEDRIVE_CHUNK_SIZE);
      const chunk = data.subarray(start, end);
      const putRes = await this.fetchImpl(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Length': String(chunk.byteLength),
          'Content-Range': `bytes ${start}-${end - 1}/${total}`,
        },
        body: new Uint8Array(chunk),
      });
      if (!putRes.ok) {
        const detail = await readShortErrorDetail(putRes);
        throw new Error(`OneDrive 分片上传失败 (${remoteRelPath}, HTTP ${putRes.status})${detail}`);
      }
    }
  }

  async downloadFile(remoteRelPath: string): Promise<Buffer> {
    const tok = await this.token();
    const res = await this.fetchImpl(this.itemEndpoint(remoteRelPath, '/content'), {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (!res.ok) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`OneDrive 下载失败 (${remoteRelPath}, HTTP ${res.status})${detail}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async listFiles(remoteDirRelPath: string): Promise<Array<{ name: string; size?: number }>> {
    const tok = await this.token();
    const res = await this.fetchImpl(this.itemEndpoint(remoteDirRelPath, '/children?$select=name,size,file'), {
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (res.status === 404) return [];
    if (!res.ok) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`OneDrive 列举目录失败 (HTTP ${res.status})${detail}`);
    }
    const json = (await res.json()) as { value?: Array<{ name: string; size?: number; file?: unknown }> };
    return (json.value || [])
      .filter((item) => Boolean(item.file))
      .map((item) => ({ name: item.name, size: item.size }));
  }

  async deleteFile(remoteRelPath: string): Promise<void> {
    const tok = await this.token();
    const res = await this.fetchImpl(this.itemEndpoint(remoteRelPath, ''), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (!res.ok && res.status !== 404) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`OneDrive 删除失败 (HTTP ${res.status})${detail}`);
    }
  }
}

export class DropboxBackupProvider implements BackupStorageProvider {
  readonly id = 'dropbox' as const;

  constructor(
    private readonly creds: OAuthDriveCredentials,
    private readonly remoteBasePath: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  private async token(): Promise<string> {
    return refreshAccessToken('dropbox', this.creds, this.fetchImpl);
  }

  async testConnection(): Promise<{ ok: true; detail: string }> {
    const tok = await this.token();
    // Prefer files/list_folder on root ("") which only needs files.metadata.read and works in both App Folder & Full Dropbox
    const listRes = await this.fetchImpl('https://api.dropboxapi.com/2/files/list_folder', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '', limit: 1 }),
    });
    if (listRes.ok) {
      return { ok: true, detail: `Dropbox（${this.creds.accountEmail || '已关联账号'}）连接正常` };
    }
    const accRes = await this.fetchImpl('https://api.dropboxapi.com/2/users/get_current_account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}` },
    });
    if (accRes.ok) {
      return { ok: true, detail: `Dropbox（${this.creds.accountEmail || '已关联账号'}）连接正常` };
    }
    const detail = await readShortErrorDetail(listRes);
    throw new Error(`Dropbox 连接测试失败 (HTTP ${listRes.status})${detail}`);
  }

  async uploadFile(remoteRelPath: string, data: Buffer): Promise<void> {
    const tok = await this.token();
    const fullPath = joinCleanPath(this.remoteBasePath, remoteRelPath);
    const res = await this.fetchImpl('https://content.dropboxapi.com/2/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tok}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': encodeDropboxApiArg({
          path: fullPath,
          mode: 'overwrite',
          autorename: false,
          mute: true,
        }),
      },
      body: new Uint8Array(data),
    });
    if (!res.ok) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`Dropbox 上传失败 (${remoteRelPath}, HTTP ${res.status})${detail}`);
    }
  }

  async downloadFile(remoteRelPath: string): Promise<Buffer> {
    const tok = await this.token();
    const fullPath = joinCleanPath(this.remoteBasePath, remoteRelPath);
    const res = await this.fetchImpl('https://content.dropboxapi.com/2/files/download', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tok}`,
        'Dropbox-API-Arg': encodeDropboxApiArg({ path: fullPath }),
      },
    });
    if (!res.ok) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`Dropbox 下载失败 (${remoteRelPath}, HTTP ${res.status})${detail}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async listFiles(remoteDirRelPath: string): Promise<Array<{ name: string; size?: number }>> {
    const tok = await this.token();
    const fullPath = joinCleanPath(this.remoteBasePath, remoteDirRelPath);
    const res = await this.fetchImpl('https://api.dropboxapi.com/2/files/list_folder', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: fullPath === '/' ? '' : fullPath }),
    });
    if (res.status === 409) return []; // path not found
    if (!res.ok) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`Dropbox 列举目录失败 (HTTP ${res.status})${detail}`);
    }
    const json = (await res.json()) as {
      entries?: Array<{ '.tag': string; name: string; size?: number }>;
    };
    return (json.entries || [])
      .filter((e) => e['.tag'] === 'file')
      .map((e) => ({ name: e.name, size: e.size }));
  }

  async deleteFile(remoteRelPath: string): Promise<void> {
    const tok = await this.token();
    const fullPath = joinCleanPath(this.remoteBasePath, remoteRelPath);
    const res = await this.fetchImpl('https://api.dropboxapi.com/2/files/delete_v2', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: fullPath }),
    });
    if (!res.ok && res.status !== 409) {
      const detail = await readShortErrorDetail(res);
      throw new Error(`Dropbox 删除失败 (HTTP ${res.status})${detail}`);
    }
  }
}
