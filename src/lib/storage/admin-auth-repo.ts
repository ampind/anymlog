import { DATA_PATHS } from '../env';
import { atomicWriteJson, fileMutex, readJsonIfExists } from './atomic';
import { hashPasswordScrypt, verifyPasswordScrypt } from './crypto';

export interface AdminAuthRecord {
  salt: string;
  hash: string;
  sessionVersion: number;
  updatedAt: string;
}

export async function isAdminInitialized(): Promise<boolean> {
  const existing = await readJsonIfExists<AdminAuthRecord | null>(DATA_PATHS.adminFile, null);
  if (existing && existing.salt && existing.hash) {
    return true;
  }
  // Backward compatibility: if INITIAL_ADMIN_PASSWORD is explicitly supplied via env,
  // validate and bootstrap via ensureAdminConfig() (which rejects weak/default passwords in production).
  const envPwd = (process.env.INITIAL_ADMIN_PASSWORD || '').trim();
  if (envPwd) {
    await ensureAdminConfig();
    return true;
  }
  return false;
}

export async function initializeAdminPasswordOnce(password: string): Promise<AdminAuthRecord> {
  return fileMutex.runExclusive(DATA_PATHS.adminFile, async () => {
    const existing = await readJsonIfExists<AdminAuthRecord | null>(DATA_PATHS.adminFile, null);
    if (existing && existing.salt && existing.hash) {
      throw new Error('站点已完成初始化，禁止重复设置初始密码');
    }
    const cleanPwd = String(password || '');
    if (cleanPwd.length < 8) {
      throw new Error('管理员密码至少需要 8 位字符');
    }
    const { salt, hash } = hashPasswordScrypt(cleanPwd);
    const record: AdminAuthRecord = {
      salt,
      hash,
      sessionVersion: 1,
      updatedAt: new Date().toISOString(),
    };
    await atomicWriteJson(DATA_PATHS.adminFile, record);
    return record;
  });
}

export async function ensureAdminConfig(): Promise<AdminAuthRecord> {
  const existing = await readJsonIfExists<AdminAuthRecord | null>(DATA_PATHS.adminFile, null);
  if (existing && existing.salt && existing.hash) {
    return existing;
  }
  const envPwd = (process.env.INITIAL_ADMIN_PASSWORD || '').trim();
  if (process.env.NODE_ENV === 'production') {
    if (
      !envPwd ||
      envPwd.length < 8 ||
      envPwd === 'mrsong2026' ||
      envPwd === 'REPLACE_WITH_STRONG_ADMIN_PASSWORD'
    ) {
      throw new Error(
        '[Security] Production first boot requires a non-default INITIAL_ADMIN_PASSWORD (>=8 chars, cannot be mrsong2026)'
      );
    }
  }
  const initialPwd = envPwd || 'mrsong2026';
  const { salt, hash } = hashPasswordScrypt(initialPwd);
  const record: AdminAuthRecord = {
    salt,
    hash,
    sessionVersion: 1,
    updatedAt: new Date().toISOString(),
  };
  await atomicWriteJson(DATA_PATHS.adminFile, record);
  return record;
}

export async function verifyAdminPassword(password: string): Promise<{ ok: boolean; sessionVersion: number }> {
  const record = await ensureAdminConfig();
  const ok = verifyPasswordScrypt(password, record.salt, record.hash);
  return { ok, sessionVersion: record.sessionVersion };
}

export async function updateAdminPassword(currentPassword: string, newPassword: string): Promise<number> {
  if (newPassword.trim().length < 8) {
    throw new Error('新登录密码至少需要 8 位字符');
  }
  return fileMutex.runExclusive(DATA_PATHS.adminFile, async () => {
    const record = await ensureAdminConfig();
    if (!verifyPasswordScrypt(currentPassword, record.salt, record.hash)) {
      throw new Error('当前管理员密码有误');
    }
    const { salt, hash } = hashPasswordScrypt(newPassword);
    const nextVersion = (record.sessionVersion || 1) + 1;
    const updated: AdminAuthRecord = {
      salt,
      hash,
      sessionVersion: nextVersion,
      updatedAt: new Date().toISOString(),
    };
    await atomicWriteJson(DATA_PATHS.adminFile, updated);
    return nextVersion;
  });
}
