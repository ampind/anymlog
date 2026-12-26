import crypto from 'node:crypto';
import zlib from 'node:zlib';

const ENC_MAGIC = Buffer.from('ANYMLOG_ENC_V1\0', 'ascii'); // 15 bytes
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;
const HEADER_LEN = ENC_MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN;

export function isEncryptedBackupBuffer(buf: Buffer): boolean {
  return buf.length > HEADER_LEN && buf.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC);
}

export function encryptBackupBuffer(plain: Buffer, passphrase: string): Buffer {
  const pwd = String(passphrase || '').trim();
  if (!pwd) throw new Error('缺少端到端备份加密口令');
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const key = crypto.scryptSync(pwd, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([ENC_MAGIC, salt, iv, tag, encrypted]);
}

export function decryptBackupBuffer(payload: Buffer, passphrase: string): Buffer {
  if (!isEncryptedBackupBuffer(payload)) {
    throw new Error('该文件不是有效的 AnyMlog 加密备份格式');
  }
  const pwd = String(passphrase || '').trim();
  if (!pwd) throw new Error('解密此备份需要提供端到端备份口令');

  let offset = ENC_MAGIC.length;
  const salt = payload.subarray(offset, offset + SALT_LEN);
  offset += SALT_LEN;
  const iv = payload.subarray(offset, offset + IV_LEN);
  offset += IV_LEN;
  const tag = payload.subarray(offset, offset + TAG_LEN);
  offset += TAG_LEN;
  const ciphertext = payload.subarray(offset);

  try {
    const key = crypto.scryptSync(pwd, salt, 32, { N: 16384, r: 8, p: 1 });
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('备份口令错误或密文已损坏，无法解密');
  }
}

export interface ArchiveEntry {
  relPath: string;
  data: Buffer;
  mtimeMs?: number;
}

function writeOctal(buf: Buffer, offset: number, length: number, value: number): void {
  const str = Math.max(0, Math.floor(value)).toString(8);
  const padded = str.padStart(length - 1, '0').slice(-(length - 1));
  buf.write(padded, offset, length - 1, 'ascii');
  buf[offset + length - 1] = 0;
}

function splitTarPath(relPath: string): { name: string; prefix: string } {
  const clean = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
  if (Buffer.byteLength(clean, 'utf-8') <= 100) {
    return { name: clean, prefix: '' };
  }
  const idx = clean.lastIndexOf('/');
  if (idx > 0) {
    const prefix = clean.slice(0, idx);
    const name = clean.slice(idx + 1);
    if (Buffer.byteLength(prefix, 'utf-8') <= 155 && Buffer.byteLength(name, 'utf-8') <= 100) {
      return { name, prefix };
    }
  }
  throw new Error(`归档路径过长，超出 USTAR 限制：${clean}`);
}

/**
 * Creates a standard POSIX USTAR `.tar.gz` archive (directly extractable via `tar -xzf` on macOS/Linux).
 */
export function packTarGz(entries: ArchiveEntry[]): Buffer {
  const blocks: Buffer[] = [];

  for (const entry of entries) {
    const { name, prefix } = splitTarPath(entry.relPath);
    const header = Buffer.alloc(512, 0);
    header.write(name, 0, 100, 'utf-8');
    writeOctal(header, 100, 8, 0o644);
    writeOctal(header, 108, 8, 0);
    writeOctal(header, 116, 8, 0);
    writeOctal(header, 124, 12, entry.data.byteLength);
    writeOctal(header, 136, 12, Math.floor((entry.mtimeMs || Date.now()) / 1000));
    header.fill(0x20, 148, 156); // checksum field placeholder spaces
    header[156] = 0x30; // '0' regular file
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');
    if (prefix) {
      header.write(prefix, 345, 155, 'utf-8');
    }

    let sum = 0;
    for (let i = 0; i < 512; i += 1) sum += header[i];
    const chk = sum.toString(8).padStart(6, '0');
    header.write(chk, 148, 6, 'ascii');
    header[154] = 0;
    header[155] = 0x20;

    blocks.push(header);
    if (entry.data.byteLength > 0) {
      blocks.push(entry.data);
      const pad = (512 - (entry.data.byteLength % 512)) % 512;
      if (pad > 0) blocks.push(Buffer.alloc(pad, 0));
    }
  }

  // Standard 1024-byte EOF trailer
  blocks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(blocks), { level: 6 });
}

const MAX_RESTORE_FILES = 10_000;
const MAX_RESTORE_TOTAL_BYTES = 512 * 1024 * 1024; // 512MB safety cap

/**
 * Safely extracts a `.tar.gz` buffer with path-traversal and decompression-bomb guards.
 */
export function unpackTarGz(gzBuffer: Buffer): ArchiveEntry[] {
  const tar = zlib.gunzipSync(gzBuffer, { maxOutputLength: MAX_RESTORE_TOTAL_BYTES });
  const entries: ArchiveEntry[] = [];
  let offset = 0;
  let totalBytes = 0;

  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    offset += 512;

    // Zero block marks end of archive
    let allZero = true;
    for (let i = 0; i < 512; i += 1) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const rawName = header.subarray(0, 100).toString('utf-8').replace(/\0.*$/, '');
    const rawPrefix = header.subarray(345, 500).toString('utf-8').replace(/\0.*$/, '');
    const sizeStr = header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim();
    const mtimeStr = header.subarray(136, 148).toString('ascii').replace(/\0.*$/, '').trim();
    const typeFlag = header[156];

    const size = Number.parseInt(sizeStr || '0', 8);
    if (!Number.isFinite(size) || size < 0 || offset + size > tar.length) {
      throw new Error('归档文件头损坏或体积越界');
    }

    const data = Buffer.from(tar.subarray(offset, offset + size));
    const padded = Math.ceil(size / 512) * 512;
    offset += padded;

    // Only accept regular files (0 or '0')
    if (typeFlag !== 0 && typeFlag !== 0x30) continue;

    const relPath = (rawPrefix ? `${rawPrefix}/${rawName}` : rawName).replace(/\\/g, '/').replace(/^\/+/, '');
    if (!relPath || relPath.includes('\0') || relPath.split('/').some((seg) => seg === '..' || seg === '.')) {
      throw new Error(`检测到非法归档路径：${relPath}`);
    }

    totalBytes += size;
    if (entries.length >= MAX_RESTORE_FILES || totalBytes > MAX_RESTORE_TOTAL_BYTES) {
      throw new Error('归档条目数或解压体积超出安全上限');
    }

    const mtimeSec = Number.parseInt(mtimeStr || '0', 8);
    entries.push({
      relPath,
      data,
      mtimeMs: Number.isFinite(mtimeSec) && mtimeSec > 0 ? mtimeSec * 1000 : Date.now(),
    });
  }

  return entries;
}
