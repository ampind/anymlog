import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-backup-test-'));
process.env.DATA_DIR = tmpDir;
process.env.DISABLE_FS_WATCH = '1';
process.env.MASTER_KEY = 'backup-test-master-key-32bytes-minimum-2026';

const {
  decryptBackupBuffer,
  encryptBackupBuffer,
  isEncryptedBackupBuffer,
  packTarGz,
  unpackTarGz,
} = await import('../src/lib/backup/archive-crypto');
const {
  getBackupConfigDecrypted,
  getBackupConfigPublicView,
  saveBackupConfig,
} = await import('../src/lib/backup/config-repo');
const {
  buildLocalFullBackupArchive,
  restoreFromCloudSnapshot,
  runIncrementalBackup,
  runTextSnapshotBackup,
} = await import('../src/lib/backup/engine');
const { S3BackupProvider, WebDavBackupProvider } = await import('../src/lib/backup/providers/s3-webdav');
const { DropboxBackupProvider, OneDriveBackupProvider } = await import('../src/lib/backup/providers/oauth-drives');
const { createPostOnDisk, updatePostOnDisk } = await import('../src/lib/storage/posts-repo');
const { indexEngine } = await import('../src/lib/storage/index-engine');

import type { BackupStorageProvider } from '../src/lib/backup/types';

test.after(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

class MemoryBackupProvider implements BackupStorageProvider {
  readonly id = 's3' as const;
  readonly files = new Map<string, Buffer>();
  uploadCalls: string[] = [];

  async testConnection() {
    return { ok: true as const, detail: 'memory ok' };
  }
  async uploadFile(remoteRelPath: string, data: Buffer) {
    this.uploadCalls.push(remoteRelPath);
    this.files.set(remoteRelPath, Buffer.from(data));
  }
  async downloadFile(remoteRelPath: string) {
    const buf = this.files.get(remoteRelPath);
    if (!buf) throw new Error(`not found: ${remoteRelPath}`);
    return Buffer.from(buf);
  }
  async listFiles(remoteDirRelPath: string) {
    const prefix = `${remoteDirRelPath.replace(/^\/+|\/+$/g, '')}/`;
    return Array.from(this.files.entries())
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, v]) => ({ name: k.slice(prefix.length), size: v.byteLength }));
  }
  async deleteFile(remoteRelPath: string) {
    this.files.delete(remoteRelPath);
  }
}

test('backup-001: tar.gz archive + AES-256-GCM encryption roundtrip & wrong passphrase rejection', () => {
  const archive = packTarGz([
    { relPath: 'posts/hello.md', data: Buffer.from('# 你好松先生\n正文测试', 'utf-8') },
    { relPath: 'config/site.json', data: Buffer.from('{"siteName":"AnyMlog"}', 'utf-8') },
  ]);
  assert.equal(isEncryptedBackupBuffer(archive), false);

  const encrypted = encryptBackupBuffer(archive, 'Strong-Passphrase-2026!');
  assert.equal(isEncryptedBackupBuffer(encrypted), true);
  assert.throws(() => decryptBackupBuffer(encrypted, 'wrong-passphrase'), /无法解密/);

  const decrypted = decryptBackupBuffer(encrypted, 'Strong-Passphrase-2026!');
  const entries = unpackTarGz(decrypted);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].relPath, 'posts/hello.md');
  assert.ok(entries[0].data.toString('utf-8').includes('你好松先生'));
});

test('backup-001: config persistence N=2 preserves secrets and enforces encryption passphrase', async () => {
  await assert.rejects(
    () => saveBackupConfig({ encryptEnabled: true, encryptionPassphrase: '' }),
    /独立备份口令/
  );

  // Round 1: save S3 + Google Drive credentials
  await saveBackupConfig({
    provider: 'google_drive',
    remoteBasePath: '/My-Backup',
    includeDrafts: false,
    encryptEnabled: true,
    encryptionPassphrase: 'My-Secret-Pass-1',
    googleDrive: { clientId: 'gd-cid-1', clientSecret: 'gd-sec-1' },
    s3: { endpoint: 'https://r2.example.com', bucket: 'blog-bk', accessKeyId: 'ak1', secretAccessKey: 'sk1' },
  });

  // Round 2: update schedule without re-sending secrets -> secrets must remain intact
  await saveBackupConfig({
    scheduleTime: '04:30',
    keepSnapshots: 7,
    googleDrive: { clientId: 'gd-cid-1', clientSecret: '' },
  });

  const dec = await getBackupConfigDecrypted();
  assert.equal(dec.scheduleTime, '04:30');
  assert.equal(dec.keepSnapshots, 7);
  assert.equal(dec.googleDrive.clientSecret, 'gd-sec-1');
  assert.equal(dec.s3.secretAccessKey, 'sk1');
  assert.equal(dec.encryptionPassphrase, 'My-Secret-Pass-1');

  const pub = await getBackupConfigPublicView();
  assert.equal(pub.googleDrive.hasClientSecret, true);
  assert.equal(pub.hasEncryptionPassphrase, true);
  assert.equal(pub.includeDrafts, false);
});

test('backup-001: N=2 incremental mirror skips unchanged files, encrypted snapshot & full restore roundtrip', async () => {
  await indexEngine.rebuildAll();
  const post1 = await createPostOnDisk({
    skill: 'article',
    visibility: 'public',
    title: '备份回归测试文章一',
    tags: ['备份'],
    markdown: '这是第一轮写入的原始内容。',
  });
  await createPostOnDisk({
    skill: 'moment',
    visibility: 'private',
    title: '私密测试笔记',
    tags: ['私密'],
    markdown: '私密内容也应加密备份与恢复。',
  });
  await indexEngine.rebuildAll();

  await saveBackupConfig({
    provider: 's3',
    remoteBasePath: '/AnyMlog-Backup',
    encryptEnabled: true,
    encryptionPassphrase: 'Restore-Key-2026',
    keepSnapshots: 2,
    s3: { endpoint: 'https://mock.local', bucket: 'bk', accessKeyId: 'ak', secretAccessKey: 'sk' },
  });

  const mem = new MemoryBackupProvider();

  // Round 1: initial incremental backup uploads all scanned files encrypted (.enc)
  const r1 = await runIncrementalBackup({ trigger: 'manual', providerOverride: mem });
  assert.ok(r1.uploadedCount >= 2);
  assert.ok(Array.from(mem.files.keys()).every((k) => k.endsWith('.enc')));

  // Round 2: mutate only post1 -> incremental backup uploads strictly the changed file
  await updatePostOnDisk(post1.slug, { markdown: '这是第二轮修订后的正文内容。' });
  mem.uploadCalls = [];
  const r2 = await runIncrementalBackup({ trigger: 'auto-incremental', providerOverride: mem });
  assert.equal(r2.uploadedCount, 1);
  assert.ok(r2.skippedCount >= 1);

  // Generate encrypted text snapshot
  const snapRes = await runTextSnapshotBackup({ trigger: 'scheduled-snapshot', providerOverride: mem });
  assert.equal(snapRes.snapshot.encrypted, true);
  assert.ok(mem.files.has(`snapshots/${snapRes.snapshot.name}`));

  // Export local full archive
  const fullLocal = await buildLocalFullBackupArchive({ encrypt: true, passphrase: 'Restore-Key-2026' });
  assert.ok(fullLocal.fileName.endsWith('.tar.gz.enc'));
  assert.ok(fullLocal.fileCount >= 2);

  // Corrupt local post1 then restore from cloud snapshot
  await updatePostOnDisk(post1.slug, { markdown: '被意外覆盖损坏的内容' });
  const restored = await restoreFromCloudSnapshot(snapRes.snapshot.name, 'Restore-Key-2026', mem);
  assert.ok(restored.restoredCount >= 2);
  assert.ok(restored.safetyBackupFile.startsWith('.restore-safety-'));

  const afterRestore = await indexEngine.getPostBySlugHydrated(post1.slug, { includePrivate: true });
  assert.ok(afterRestore?.post.markdown.includes('第二轮修订后的正文内容'));
});

test('backup-001: S3 SigV4 & WebDAV providers roundtrip over live local HTTP server', async () => {
  const store = new Map<string, Buffer>();
  let lastAuth = '';

  const server = http.createServer((req, res) => {
    lastAuth = String(req.headers.authorization || '');
    const urlPath = (req.url || '/').split('?')[0];
    if (req.method === 'MKCOL') {
      res.writeHead(201);
      res.end();
      return;
    }
    if (req.method === 'PROPFIND') {
      res.writeHead(207, { 'Content-Type': 'application/xml' });
      res.end('<d:multistatus xmlns:d="DAV:"><d:response><d:href>/</d:href></d:response></d:multistatus>');
      return;
    }
    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        store.set(urlPath, Buffer.concat(chunks));
        res.writeHead(200);
        res.end();
      });
      return;
    }
    if (req.method === 'GET') {
      if ((req.url || '').includes('list-type=2')) {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end('<ListBucketResult></ListBucketResult>');
        return;
      }
      const data = store.get(urlPath);
      if (!data) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200);
      res.end(data);
      return;
    }
    if (req.method === 'DELETE') {
      store.delete(urlPath);
      res.writeHead(204);
      res.end();
      return;
    }
    res.writeHead(405);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const endpoint = `http://127.0.0.1:${addr.port}`;

    // Test S3 SigV4 provider
    const s3 = new S3BackupProvider(
      { endpoint, region: 'auto', bucket: 'test-bkt', accessKeyId: 'AKID', secretAccessKey: 'SECRET', forcePathStyle: true },
      '/AnyMlog-Backup'
    );
    const s3Conn = await s3.testConnection();
    assert.equal(s3Conn.ok, true);
    assert.ok(lastAuth.startsWith('AWS4-HMAC-SHA256 Credential=AKID/'));
    await s3.uploadFile('mirror/posts/a.md', Buffer.from('hello s3'));
    const s3Down = await s3.downloadFile('mirror/posts/a.md');
    assert.equal(s3Down.toString('utf-8'), 'hello s3');
    await s3.deleteFile('mirror/posts/a.md');

    // Test WebDAV provider
    const dav = new WebDavBackupProvider(
      { endpoint, username: 'song', password: 'pw' },
      '/AnyMlog-Backup'
    );
    const davConn = await dav.testConnection();
    assert.equal(davConn.ok, true);
    assert.ok(lastAuth.startsWith('Basic '));
    await dav.uploadFile('mirror/posts/b.md', Buffer.from('hello webdav'));
    const davDown = await dav.downloadFile('mirror/posts/b.md');
    assert.equal(davDown.toString('utf-8'), 'hello webdav');
    await dav.deleteFile('mirror/posts/b.md');
  } finally {
    server.close();
  }
});

test('backup-001: Dropbox ASCII header escape, OneDrive AppFolder fallback & >4MB chunked upload', async () => {
  // 1. Dropbox: non-ASCII Chinese filename must be escaped to \uXXXX in Dropbox-API-Arg header
  let capturedHeader = '';
  const dbx = new DropboxBackupProvider(
    {
      clientId: 'cid',
      clientSecret: 'sec',
      refreshToken: 'ref',
      accessToken: 'tok',
      accessTokenExpiresAt: Date.now() + 600_000,
    },
    '/AnyMlog-Backup',
    (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('list_folder')) {
        return new Response(JSON.stringify({ entries: [] }), { status: 200 });
      }
      if (u.includes('files/upload')) {
        capturedHeader = String((init?.headers as Record<string, string>)['Dropbox-API-Arg'] || '');
        return new Response(JSON.stringify({ id: 'id:1' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch
  );
  const dbxConn = await dbx.testConnection();
  assert.equal(dbxConn.ok, true);
  await dbx.uploadFile('mirror/posts/西湖喝茶.md', Buffer.from('hello'));
  assert.ok(/^[\x20-\x7e]+$/.test(capturedHeader), 'Dropbox-API-Arg header must be pure ASCII');
  assert.ok(capturedHeader.includes('\\u'));

  // 2. OneDrive: 403 on /me/drive/root falls back to /special/approot & >4MB uses createUploadSession
  const calledUrls: string[] = [];
  let chunkCount = 0;
  const od = new OneDriveBackupProvider(
    {
      clientId: 'cid',
      clientSecret: 'sec',
      refreshToken: 'ref',
      accessToken: 'tok',
      accessTokenExpiresAt: Date.now() + 600_000,
    },
    '/AnyMlog-Backup',
    (async (url: string | URL) => {
      const u = String(url);
      calledUrls.push(u);
      if (u.includes('/me/drive/root?')) return new Response('forbidden', { status: 403 });
      if (u.includes('/special/approot?')) return new Response(JSON.stringify({ id: 'app1' }), { status: 200 });
      if (u.includes('createUploadSession')) {
        return new Response(JSON.stringify({ uploadUrl: 'https://upload.mock/session/1' }), { status: 200 });
      }
      if (u.startsWith('https://upload.mock/session/1')) {
        chunkCount += 1;
        return new Response(JSON.stringify({ id: 'f1' }), { status: 202 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch
  );
  const odConn = await od.testConnection();
  assert.equal(odConn.ok, true);
  assert.ok(calledUrls.some((u) => u.includes('/special/approot?')));

  await od.uploadFile('mirror/media/big.bin', Buffer.alloc(4 * 1024 * 1024 + 1024, 1));
  assert.equal(chunkCount, 2, 'Files > 4MB must be uploaded in 2 chunks via upload session');
});
