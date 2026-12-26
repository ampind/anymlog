import crypto from 'node:crypto';

const FORBIDDEN_PROD_SECRETS = new Set([
  'mrsong-dev-master-key-please-replace-in-prod-2026',
  'mrsong-guest-cookie-secret-change-in-prod',
  'mrsong-admin-cookie-secret-change-in-prod',
  'mrsong-default-master-key-2026',
  'mrsong-guest-fallback-2026',
  'mrsong-admin-fallback-2026',
  'REPLACE_WITH_32_PLUS_CHAR_RANDOM_MASTER_KEY',
  'REPLACE_WITH_32_PLUS_CHAR_RANDOM_GUEST_SECRET',
  'REPLACE_WITH_32_PLUS_CHAR_RANDOM_ADMIN_SECRET',
]);

const DERIVED_KEY_CACHE = new Map<string, Buffer>();
const MAX_KEY_CACHE_SIZE = 64;

function deriveKey(purpose: string, secretEnvName: string, fallbackSecret: string): Buffer {
  const explicitSecret = (process.env[secretEnvName] || process.env.MASTER_KEY || '').trim();
  if (process.env.NODE_ENV === 'production') {
    if (
      !explicitSecret ||
      explicitSecret.length < 16 ||
      FORBIDDEN_PROD_SECRETS.has(explicitSecret)
    ) {
      throw new Error(
        `[Security] Production environment requires a non-default ${secretEnvName} or MASTER_KEY (>=16 chars)`
      );
    }
  }
  const rawSecret = explicitSecret || fallbackSecret;
  const cacheKey = `${purpose}\u0000${rawSecret}`;
  const cached = DERIVED_KEY_CACHE.get(cacheKey);
  if (cached) return cached;

  const derived = crypto.scryptSync(rawSecret, `mrsong-salt:${purpose}`, 32);
  if (DERIVED_KEY_CACHE.size >= MAX_KEY_CACHE_SIZE) {
    const oldest = DERIVED_KEY_CACHE.keys().next().value;
    if (oldest) DERIVED_KEY_CACHE.delete(oldest);
  }
  DERIVED_KEY_CACHE.set(cacheKey, derived);
  return derived;
}

export interface EncryptedPayload {
  iv: string;
  tag: string;
  ciphertext: string;
}

export function encryptSecret(plaintext: string): EncryptedPayload {
  const key = deriveKey('aes-config', 'MASTER_KEY', 'mrsong-default-master-key-2026');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    ciphertext: encrypted.toString('base64url'),
  };
}

export function decryptSecretStrict(payload: EncryptedPayload | null | undefined): string | null {
  if (!payload || !payload.ciphertext || !payload.iv || !payload.tag) {
    return null;
  }
  try {
    const key = deriveKey('aes-config', 'MASTER_KEY', 'mrsong-default-master-key-2026');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(payload.iv, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(payload.tag, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  } catch {
    return null;
  }
}

export function decryptSecret(payload: EncryptedPayload | null | undefined): string {
  return decryptSecretStrict(payload) ?? '';
}

export function hashPasswordScrypt(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(32);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return {
    salt: salt.toString('base64url'),
    hash: hash.toString('base64url'),
  };
}

export function verifyPasswordScrypt(password: string, saltB64: string, hashB64: string): boolean {
  try {
    const salt = Buffer.from(saltB64, 'base64url');
    const expected = Buffer.from(hashB64, 'base64url');
    const actual = crypto.scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function signHmacToken(
  payload: Record<string, unknown>,
  purpose: 'guest' | 'admin'
): string {
  const secretEnv = purpose === 'admin' ? 'ADMIN_COOKIE_SECRET' : 'GUEST_COOKIE_SECRET';
  const key = deriveKey(`hmac-${purpose}`, secretEnv, `mrsong-${purpose}-fallback-2026`);
  const data = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', key).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyHmacToken<T extends Record<string, unknown>>(
  token: string | undefined | null,
  purpose: 'guest' | 'admin'
): T | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const data = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!data || !sig) return null;

  const secretEnv = purpose === 'admin' ? 'ADMIN_COOKIE_SECRET' : 'GUEST_COOKIE_SECRET';
  const key = deriveKey(`hmac-${purpose}`, secretEnv, `mrsong-${purpose}-fallback-2026`);
  const expectedSig = crypto.createHmac('sha256', key).update(data).digest();
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as T;
    return parsed;
  } catch {
    return null;
  }
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf-8').digest('hex');
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}
