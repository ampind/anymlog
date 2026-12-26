import { DATA_PATHS } from '../env';
import { atomicWriteJson, fileMutex, readJsonIfExists } from './atomic';
import {
  constantTimeEqualHex,
  decryptSecret,
  decryptSecretStrict,
  encryptSecret,
  sha256Hex,
  type EncryptedPayload,
} from './crypto';
import type { AccessControlAdminView, AccessControlState, AccessMode } from './types';

export const DEFAULT_PASSCODE = '冬至松风2026';

interface StoredAccessConfig {
  mode: AccessMode;
  allowSearchIndexing?: boolean;
  openDirectToTimeline?: boolean;
  passcodeEncrypted: EncryptedPayload;
  passcodeVersion: number;
  passcodeUpdatedAt: string;
  updatedAt: string;
}

const VALID_MODES = new Set<AccessMode>(['whitelist', 'passcode', 'open']);

let cachedFilePath = '';
let cachedRecord: StoredAccessConfig | null = null;

export function isValidAccessMode(val: unknown): val is AccessMode {
  return typeof val === 'string' && VALID_MODES.has(val as AccessMode);
}

function buildInitialAccessRecord(): StoredAccessConfig {
  const now = new Date().toISOString();
  return {
    mode: 'whitelist',
    allowSearchIndexing: false,
    openDirectToTimeline: false,
    passcodeEncrypted: encryptSecret(DEFAULT_PASSCODE),
    passcodeVersion: 1,
    passcodeUpdatedAt: now,
    updatedAt: now,
  };
}

function decryptStoredPasscode(payload: EncryptedPayload | undefined | null): string {
  if (!payload || !payload.iv || !payload.tag || !payload.ciphertext) {
    return DEFAULT_PASSCODE;
  }
  try {
    const plain = decryptSecret(payload).trim();
    return plain || DEFAULT_PASSCODE;
  } catch (err) {
    console.warn('[access-mode-repo] Failed to decrypt passcode, falling back to default:', err);
    return DEFAULT_PASSCODE;
  }
}

async function ensureStoredAccessConfig(): Promise<StoredAccessConfig> {
  const targetFile = DATA_PATHS.accessConfigFile;
  if (cachedRecord && cachedFilePath === targetFile) {
    return cachedRecord;
  }

  const existing = await readJsonIfExists<Partial<StoredAccessConfig> | null>(targetFile, null);
  if (
    existing &&
    isValidAccessMode(existing.mode) &&
    existing.passcodeEncrypted &&
    typeof existing.passcodeVersion === 'number' &&
    existing.passcodeVersion >= 1
  ) {
    const normalized: StoredAccessConfig = {
      mode: existing.mode,
      allowSearchIndexing: Boolean(existing.allowSearchIndexing),
      openDirectToTimeline: Boolean(existing.openDirectToTimeline),
      passcodeEncrypted: existing.passcodeEncrypted,
      passcodeVersion: existing.passcodeVersion,
      passcodeUpdatedAt: existing.passcodeUpdatedAt || existing.updatedAt || new Date().toISOString(),
      updatedAt: existing.updatedAt || new Date().toISOString(),
    };
    cachedFilePath = targetFile;
    cachedRecord = normalized;
    return normalized;
  }

  return fileMutex.runExclusive(targetFile, async () => {
    const doubleCheck = await readJsonIfExists<Partial<StoredAccessConfig> | null>(targetFile, null);
    if (
      doubleCheck &&
      isValidAccessMode(doubleCheck.mode) &&
      doubleCheck.passcodeEncrypted &&
      typeof doubleCheck.passcodeVersion === 'number'
    ) {
      const normalized: StoredAccessConfig = {
        mode: doubleCheck.mode,
        allowSearchIndexing: Boolean(doubleCheck.allowSearchIndexing),
        openDirectToTimeline: Boolean(doubleCheck.openDirectToTimeline),
        passcodeEncrypted: doubleCheck.passcodeEncrypted,
        passcodeVersion: doubleCheck.passcodeVersion,
        passcodeUpdatedAt:
          doubleCheck.passcodeUpdatedAt || doubleCheck.updatedAt || new Date().toISOString(),
        updatedAt: doubleCheck.updatedAt || new Date().toISOString(),
      };
      cachedFilePath = targetFile;
      cachedRecord = normalized;
      return normalized;
    }

    const fresh = buildInitialAccessRecord();
    await atomicWriteJson(targetFile, fresh);
    cachedFilePath = targetFile;
    cachedRecord = fresh;
    return fresh;
  });
}

export async function getAccessControlState(): Promise<AccessControlState> {
  const rec = await ensureStoredAccessConfig();
  return {
    mode: rec.mode,
    allowSearchIndexing: Boolean(rec.allowSearchIndexing),
    openDirectToTimeline: Boolean(rec.openDirectToTimeline),
    passcodeVersion: rec.passcodeVersion,
    passcodeUpdatedAt: rec.passcodeUpdatedAt,
    updatedAt: rec.updatedAt,
  };
}

export async function getAccessControlAdminView(): Promise<AccessControlAdminView> {
  const rec = await ensureStoredAccessConfig();
  return {
    mode: rec.mode,
    allowSearchIndexing: Boolean(rec.allowSearchIndexing),
    openDirectToTimeline: Boolean(rec.openDirectToTimeline),
    passcode: decryptStoredPasscode(rec.passcodeEncrypted),
    passcodeVersion: rec.passcodeVersion,
    passcodeUpdatedAt: rec.passcodeUpdatedAt,
    updatedAt: rec.updatedAt,
  };
}

export async function setAllowSearchIndexing(enabled: boolean): Promise<AccessControlAdminView> {
  await ensureStoredAccessConfig();
  const targetFile = DATA_PATHS.accessConfigFile;
  const updated = await fileMutex.runExclusive(targetFile, async () => {
    const curr = await ensureStoredAccessConfig();
    const next: StoredAccessConfig = {
      ...curr,
      allowSearchIndexing: Boolean(enabled),
      updatedAt: new Date().toISOString(),
    };
    await atomicWriteJson(targetFile, next);
    cachedFilePath = targetFile;
    cachedRecord = next;
    return next;
  });

  return {
    mode: updated.mode,
    allowSearchIndexing: Boolean(updated.allowSearchIndexing),
    openDirectToTimeline: Boolean(updated.openDirectToTimeline),
    passcode: decryptStoredPasscode(updated.passcodeEncrypted),
    passcodeVersion: updated.passcodeVersion,
    passcodeUpdatedAt: updated.passcodeUpdatedAt,
    updatedAt: updated.updatedAt,
  };
}

export async function setOpenDirectToTimeline(enabled: boolean): Promise<AccessControlAdminView> {
  await ensureStoredAccessConfig();
  const targetFile = DATA_PATHS.accessConfigFile;
  const updated = await fileMutex.runExclusive(targetFile, async () => {
    const curr = await ensureStoredAccessConfig();
    const next: StoredAccessConfig = {
      ...curr,
      openDirectToTimeline: Boolean(enabled),
      updatedAt: new Date().toISOString(),
    };
    await atomicWriteJson(targetFile, next);
    cachedFilePath = targetFile;
    cachedRecord = next;
    return next;
  });

  return {
    mode: updated.mode,
    allowSearchIndexing: Boolean(updated.allowSearchIndexing),
    openDirectToTimeline: Boolean(updated.openDirectToTimeline),
    passcode: decryptStoredPasscode(updated.passcodeEncrypted),
    passcodeVersion: updated.passcodeVersion,
    passcodeUpdatedAt: updated.passcodeUpdatedAt,
    updatedAt: updated.updatedAt,
  };
}

export async function setAccessMode(nextMode: AccessMode): Promise<AccessControlAdminView> {
  if (!isValidAccessMode(nextMode)) {
    throw new Error('无效的访问准入方式');
  }
  await ensureStoredAccessConfig();
  const targetFile = DATA_PATHS.accessConfigFile;
  const updated = await fileMutex.runExclusive(targetFile, async () => {
    const curr = await ensureStoredAccessConfig();
    const next: StoredAccessConfig = {
      ...curr,
      mode: nextMode,
      updatedAt: new Date().toISOString(),
    };
    await atomicWriteJson(targetFile, next);
    cachedFilePath = targetFile;
    cachedRecord = next;
    return next;
  });

  return {
    mode: updated.mode,
    allowSearchIndexing: Boolean(updated.allowSearchIndexing),
    openDirectToTimeline: Boolean(updated.openDirectToTimeline),
    passcode: decryptStoredPasscode(updated.passcodeEncrypted),
    passcodeVersion: updated.passcodeVersion,
    passcodeUpdatedAt: updated.passcodeUpdatedAt,
    updatedAt: updated.updatedAt,
  };
}

export async function updateAccessPasscode(rawPasscode: string): Promise<AccessControlAdminView> {
  const cleaned = (rawPasscode || '').normalize('NFC').trim();
  if (cleaned.length < 2 || cleaned.length > 48) {
    throw new Error('通行暗号长度请保持在 2 至 48 个字符之间');
  }

  await ensureStoredAccessConfig();
  const targetFile = DATA_PATHS.accessConfigFile;
  const updated = await fileMutex.runExclusive(targetFile, async () => {
    const curr = await ensureStoredAccessConfig();
    const now = new Date().toISOString();
    const next: StoredAccessConfig = {
      ...curr,
      passcodeEncrypted: encryptSecret(cleaned),
      passcodeVersion: (curr.passcodeVersion || 1) + 1,
      passcodeUpdatedAt: now,
      updatedAt: now,
    };
    await atomicWriteJson(targetFile, next);
    cachedFilePath = targetFile;
    cachedRecord = next;
    return next;
  });

  return {
    mode: updated.mode,
    allowSearchIndexing: Boolean(updated.allowSearchIndexing),
    openDirectToTimeline: Boolean(updated.openDirectToTimeline),
    passcode: cleaned,
    passcodeVersion: updated.passcodeVersion,
    passcodeUpdatedAt: updated.passcodeUpdatedAt,
    updatedAt: updated.updatedAt,
  };
}

export async function verifyAccessPasscode(candidate: string): Promise<{
  matched: boolean;
  passcodeVersion: number;
}> {
  const cleaned = (candidate || '').normalize('NFC').trim();
  const rec = await ensureStoredAccessConfig();
  if (!cleaned) {
    return { matched: false, passcodeVersion: rec.passcodeVersion };
  }
  const decrypted = decryptSecretStrict(rec.passcodeEncrypted);
  if (decrypted === null || !decrypted.trim()) {
    console.error('[access-mode-repo] Passcode decryption failed (Fail-Closed: rejecting access)');
    return { matched: false, passcodeVersion: rec.passcodeVersion };
  }
  const activePasscode = decrypted.trim();
  const candidateHash = sha256Hex(`passcode:${cleaned}`);
  const activeHash = sha256Hex(`passcode:${activePasscode}`);
  const matched = constantTimeEqualHex(candidateHash, activeHash);
  return {
    matched,
    passcodeVersion: rec.passcodeVersion,
  };
}
