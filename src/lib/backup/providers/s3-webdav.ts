import crypto from 'node:crypto';
import type {
  BackupStorageProvider,
  S3BackupCredentials,
  WebDavBackupCredentials,
} from '../types';

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf-8').digest();
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodeS3Path(key: string): string {
  return key
    .split('/')
    .filter((seg) => seg.length > 0)
    .map(encodeRfc3986)
    .join('/');
}

function joinRemoteKey(basePath: string, relPath: string): string {
  const base = basePath.replace(/^\/+|\/+$/g, '');
  const rel = relPath.replace(/^\/+|\/+$/g, '');
  return [base, rel].filter(Boolean).join('/');
}

/**
 * Lightweight zero-dependency AWS Signature Version 4 S3-compatible provider.
 * Works with Cloudflare R2, Backblaze B2, AWS S3, Aliyun OSS, MinIO, etc.
 */
export class S3BackupProvider implements BackupStorageProvider {
  readonly id = 's3' as const;
  private effectivePathStyle: boolean;

  constructor(
    private readonly creds: S3BackupCredentials,
    private readonly remoteBasePath: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    this.effectivePathStyle = creds.forcePathStyle;
  }

  private buildSignedRequest(params: {
    method: string;
    key?: string;
    query?: Record<string, string>;
    body?: Buffer;
    contentType?: string;
    pathStyleOverride?: boolean;
  }): { url: string; headers: Record<string, string> } {
    if (!this.creds.endpoint || !this.creds.bucket || !this.creds.accessKeyId || !this.creds.secretAccessKey) {
      throw new Error('请先完整填写 S3 Endpoint、Bucket、Access Key 与 Secret Key');
    }

    const baseUrl = new URL(this.creds.endpoint);
    const region = this.creds.region || 'auto';
    const service = 's3';
    const encodedKey = params.key ? encodeS3Path(params.key) : '';
    const usePathStyle = params.pathStyleOverride ?? this.effectivePathStyle;
    const hostAlreadyHasBucket = baseUrl.hostname.toLowerCase().startsWith(`${this.creds.bucket.toLowerCase()}.`);

    let host = baseUrl.host;
    let canonicalUri = '/';
    if (hostAlreadyHasBucket) {
      canonicalUri = encodedKey ? `/${encodedKey}` : '/';
    } else if (usePathStyle) {
      canonicalUri = encodedKey
        ? `/${encodeRfc3986(this.creds.bucket)}/${encodedKey}`
        : `/${encodeRfc3986(this.creds.bucket)}`;
    } else {
      host = `${this.creds.bucket}.${baseUrl.host}`;
      canonicalUri = encodedKey ? `/${encodedKey}` : '/';
    }

    const sortedQueryKeys = Object.keys(params.query || {}).sort();
    const canonicalQuery = sortedQueryKeys
      .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(params.query![k])}`)
      .join('&');

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(params.body || Buffer.alloc(0));

    const headerEntries: Array<[string, string]> = [
      ['host', host],
      ['x-amz-content-sha256', payloadHash],
      ['x-amz-date', amzDate],
    ];
    if (params.contentType) {
      headerEntries.push(['content-type', params.contentType]);
    }
    headerEntries.sort((a, b) => a[0].localeCompare(b[0]));

    const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v}\n`).join('');
    const signedHeaders = headerEntries.map(([k]) => k).join(';');

    const canonicalRequest = [
      params.method.toUpperCase(),
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const kDate = hmacSha256(`AWS4${this.creds.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf-8').digest('hex');

    const authorization = `AWS4-HMAC-SHA256 Credential=${this.creds.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const headers: Record<string, string> = {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    };
    if (params.contentType) headers['content-type'] = params.contentType;

    const url = `${baseUrl.protocol}//${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;
    return { url, headers };
  }

  async testConnection(): Promise<{ ok: true; detail: string }> {
    const query = { 'list-type': '2', 'max-keys': '1', prefix: `${joinRemoteKey(this.remoteBasePath, '')}/` };
    const req = this.buildSignedRequest({ method: 'GET', query });
    const res = await this.fetchImpl(req.url, { method: 'GET', headers: req.headers });
    if (res.ok) {
      return { ok: true, detail: `S3 Bucket「${this.creds.bucket}」连接正常` };
    }
    const text = (await res.text()).slice(0, 200);
    // Auto-fallback between path-style and virtual-hosted-style (e.g. Aliyun OSS / AWS S3)
    if (res.status === 400 || res.status === 403 || res.status === 301) {
      const altStyle = !this.effectivePathStyle;
      const altReq = this.buildSignedRequest({ method: 'GET', query, pathStyleOverride: altStyle });
      const altRes = await this.fetchImpl(altReq.url, { method: 'GET', headers: altReq.headers });
      if (altRes.ok) {
        this.effectivePathStyle = altStyle;
        return { ok: true, detail: `S3 Bucket「${this.creds.bucket}」连接正常` };
      }
    }
    throw new Error(`S3 连接失败 (HTTP ${res.status}): ${text}`);
  }

  async uploadFile(remoteRelPath: string, data: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    const key = joinRemoteKey(this.remoteBasePath, remoteRelPath);
    const req = this.buildSignedRequest({
      method: 'PUT',
      key,
      body: data,
      contentType,
    });
    const res = await this.fetchImpl(req.url, {
      method: 'PUT',
      headers: req.headers,
      body: new Uint8Array(data),
    });
    if (!res.ok) {
      const text = (await res.text()).slice(0, 200);
      throw new Error(`S3 上传失败 (${remoteRelPath}, HTTP ${res.status}): ${text}`);
    }
  }

  async downloadFile(remoteRelPath: string): Promise<Buffer> {
    const key = joinRemoteKey(this.remoteBasePath, remoteRelPath);
    const req = this.buildSignedRequest({ method: 'GET', key });
    const res = await this.fetchImpl(req.url, { method: 'GET', headers: req.headers });
    if (!res.ok) {
      throw new Error(`S3 下载失败 (${remoteRelPath}, HTTP ${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async listFiles(remoteDirRelPath: string): Promise<Array<{ name: string; size?: number }>> {
    const prefixBase = joinRemoteKey(this.remoteBasePath, remoteDirRelPath);
    const prefix = prefixBase ? `${prefixBase}/` : '';
    const req = this.buildSignedRequest({
      method: 'GET',
      query: { 'list-type': '2', prefix },
    });
    const res = await this.fetchImpl(req.url, { method: 'GET', headers: req.headers });
    if (!res.ok) {
      throw new Error(`S3 列举目录失败 (HTTP ${res.status})`);
    }
    const xml = await res.text();
    const out: Array<{ name: string; size?: number }> = [];
    const contentBlocks = xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/gi);
    for (const m of contentBlocks) {
      const block = m[1];
      const key = block.match(/<Key>([\s\S]*?)<\/Key>/i)?.[1]?.trim() || '';
      const sizeStr = block.match(/<Size>(\d+)<\/Size>/i)?.[1];
      if (!key || !key.startsWith(prefix)) continue;
      const rel = key.slice(prefix.length);
      if (rel && !rel.includes('/')) {
        out.push({ name: rel, size: sizeStr ? Number(sizeStr) : undefined });
      }
    }
    return out;
  }

  async deleteFile(remoteRelPath: string): Promise<void> {
    const key = joinRemoteKey(this.remoteBasePath, remoteRelPath);
    const req = this.buildSignedRequest({ method: 'DELETE', key });
    const res = await this.fetchImpl(req.url, { method: 'DELETE', headers: req.headers });
    if (!res.ok && res.status !== 404) {
      throw new Error(`S3 删除失败 (${remoteRelPath}, HTTP ${res.status})`);
    }
  }
}

/**
 * Standard WebDAV provider (Nextcloud, Jianguoyun, Synology NAS, Alist, InfiniCLOUD).
 */
export class WebDavBackupProvider implements BackupStorageProvider {
  readonly id = 'webdav' as const;
  private ensuredDirs = new Set<string>();

  constructor(
    private readonly creds: WebDavBackupCredentials,
    private readonly remoteBasePath: string,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    if (!this.creds.endpoint || !this.creds.username || !this.creds.password) {
      throw new Error('请先完整填写 WebDAV 服务地址、用户名与密码');
    }
    const basic = Buffer.from(`${this.creds.username}:${this.creds.password}`, 'utf-8').toString('base64');
    return {
      Authorization: `Basic ${basic}`,
      ...extra,
    };
  }

  private buildUrl(remoteRelPath: string): string {
    const base = this.creds.endpoint.replace(/\/+$/, '');
    const fullRel = joinRemoteKey(this.remoteBasePath, remoteRelPath);
    const encoded = encodeS3Path(fullRel);
    return encoded ? `${base}/${encoded}` : base;
  }

  private async ensureParentDirs(remoteRelPath: string): Promise<void> {
    const fullRel = joinRemoteKey(this.remoteBasePath, remoteRelPath);
    const parts = fullRel.split('/').filter(Boolean);
    parts.pop(); // drop file name
    const base = this.creds.endpoint.replace(/\/+$/, '');
    let acc = '';
    for (const seg of parts) {
      acc = acc ? `${acc}/${seg}` : seg;
      if (this.ensuredDirs.has(acc)) continue;
      const dirUrl = `${base}/${encodeS3Path(acc)}/`;
      const res = await this.fetchImpl(dirUrl, {
        method: 'MKCOL',
        headers: this.authHeaders(),
      });
      // Tolerate common WebDAV "already exists" or non-creatable parent status codes across Nextcloud/Jianguoyun/Synology/Alist
      if (
        !res.ok &&
        res.status !== 405 &&
        res.status !== 409 &&
        res.status !== 301 &&
        res.status !== 302
      ) {
        throw new Error(`WebDAV 创建目录失败 (${acc}, HTTP ${res.status})`);
      }
      this.ensuredDirs.add(acc);
    }
  }

  async testConnection(): Promise<{ ok: true; detail: string }> {
    const rootUrl = this.creds.endpoint.replace(/\/+$/, '') + '/';
    const res = await this.fetchImpl(rootUrl, {
      method: 'PROPFIND',
      headers: this.authHeaders({ Depth: '0' }),
    });
    if (res.ok || res.status === 207) {
      return { ok: true, detail: `WebDAV 服务连接正常` };
    }
    // Fallback to OPTIONS for minimal WebDAV servers that reject Depth: 0 PROPFIND on root
    if (res.status === 405 || res.status === 501) {
      const optRes = await this.fetchImpl(rootUrl, {
        method: 'OPTIONS',
        headers: this.authHeaders(),
      });
      if (optRes.ok) {
        return { ok: true, detail: `WebDAV 服务连接正常` };
      }
    }
    const detail = (await res.text()).trim().slice(0, 140);
    throw new Error(`WebDAV 连接失败 (HTTP ${res.status})${detail ? `：${detail}` : ''}`);
  }

  async uploadFile(remoteRelPath: string, data: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    await this.ensureParentDirs(remoteRelPath);
    const res = await this.fetchImpl(this.buildUrl(remoteRelPath), {
      method: 'PUT',
      headers: this.authHeaders({ 'Content-Type': contentType }),
      body: new Uint8Array(data),
    });
    if (!res.ok) {
      throw new Error(`WebDAV 上传失败 (${remoteRelPath}, HTTP ${res.status})`);
    }
  }

  async downloadFile(remoteRelPath: string): Promise<Buffer> {
    const res = await this.fetchImpl(this.buildUrl(remoteRelPath), {
      method: 'GET',
      headers: this.authHeaders(),
    });
    if (!res.ok) {
      throw new Error(`WebDAV 下载失败 (${remoteRelPath}, HTTP ${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  async listFiles(remoteDirRelPath: string): Promise<Array<{ name: string; size?: number }>> {
    const url = `${this.buildUrl(remoteDirRelPath)}/`;
    const res = await this.fetchImpl(url, {
      method: 'PROPFIND',
      headers: this.authHeaders({ Depth: '1' }),
    });
    if (res.status === 404) return [];
    if (!res.ok && res.status !== 207) {
      throw new Error(`WebDAV 列举目录失败 (HTTP ${res.status})`);
    }
    const xml = await res.text();
    const out: Array<{ name: string; size?: number }> = [];
    const responses = xml.matchAll(/<(?:\w+:)?response>([\s\S]*?)<\/(?:\w+:)?response>/gi);
    let idx = 0;
    for (const m of responses) {
      const block = m[1];
      const href = block.match(/<(?:\w+:)?href>([\s\S]*?)<\/(?:\w+:)?href>/i)?.[1]?.trim() || '';
      const sizeStr = block.match(/<(?:\w+:)?getcontentlength>(\d+)<\/(?:\w+:)?getcontentlength>/i)?.[1];
      idx += 1;
      if (idx === 1 || !href || href.endsWith('/')) continue;
      let decoded = '';
      try {
        decoded = decodeURIComponent(href.split('/').pop() || '');
      } catch {
        decoded = href.split('/').pop() || '';
      }
      if (decoded) {
        out.push({ name: decoded, size: sizeStr ? Number(sizeStr) : undefined });
      }
    }
    return out;
  }

  async deleteFile(remoteRelPath: string): Promise<void> {
    const res = await this.fetchImpl(this.buildUrl(remoteRelPath), {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`WebDAV 删除失败 (${remoteRelPath}, HTTP ${res.status})`);
    }
  }
}
