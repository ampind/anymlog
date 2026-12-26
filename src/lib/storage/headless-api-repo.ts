import crypto from 'node:crypto';
import { DATA_PATHS } from '../env';
import { readJsonIfExists, updateJsonLocked } from './atomic';
import { constantTimeEqualHex, decryptSecret, encryptSecret, sha256Hex } from './crypto';

export interface HeadlessApiTokenRecord {
  id: string;
  clientName: string;
  tokenPrefix: string;
  tokenHash: string;
  encryptedToken?: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface HeadlessApiCallLogEntry {
  id: string;
  timestamp: string;
  clientName: string;
  endpoint: string;
  status: 'ok' | 'error';
  durationMs: number;
  summary: string;
}

export interface HeadlessApiConfigData {
  enabled: boolean;
  tokens: HeadlessApiTokenRecord[];
  recentCalls: HeadlessApiCallLogEntry[];
}

export interface HeadlessApiTokenAdminView {
  id: string;
  clientName: string;
  tokenPrefix: string;
  tokenValue: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface HeadlessApiAdminView {
  enabled: boolean;
  tokens: HeadlessApiTokenAdminView[];
  recentCalls: HeadlessApiCallLogEntry[];
}

const DEFAULT_HEADLESS_API_CONFIG: HeadlessApiConfigData = {
  enabled: false,
  tokens: [],
  recentCalls: [],
};

export const HEADLESS_API_TOKEN_PREFIX = 'msapi_';

export async function getHeadlessApiConfig(): Promise<HeadlessApiConfigData> {
  const data = await readJsonIfExists<HeadlessApiConfigData>(
    DATA_PATHS.headlessApiConfigFile,
    DEFAULT_HEADLESS_API_CONFIG
  );
  return {
    enabled: Boolean(data.enabled),
    tokens: Array.isArray(data.tokens) ? data.tokens : [],
    recentCalls: Array.isArray(data.recentCalls) ? data.recentCalls : [],
  };
}

export async function getHeadlessApiConfigForAdmin(): Promise<HeadlessApiAdminView> {
  const cfg = await getHeadlessApiConfig();
  return {
    enabled: cfg.enabled,
    tokens: cfg.tokens.map((t) => {
      let tokenValue = '';
      if (t.encryptedToken) {
        try {
          tokenValue = decryptSecret(t.encryptedToken);
        } catch (err) {
          console.error('[headless-api-repo] Failed to decrypt token:', t.id, err);
        }
      }
      return {
        id: t.id,
        clientName: t.clientName,
        tokenPrefix: t.tokenPrefix,
        tokenValue,
        createdAt: t.createdAt,
        lastUsedAt: t.lastUsedAt,
      };
    }),
    recentCalls: cfg.recentCalls,
  };
}

export async function setHeadlessApiEnabled(enabled: boolean): Promise<boolean> {
  const updated = await updateJsonLocked<HeadlessApiConfigData>(
    DATA_PATHS.headlessApiConfigFile,
    DEFAULT_HEADLESS_API_CONFIG,
    (curr) => ({ ...curr, enabled: Boolean(enabled) })
  );
  return updated.enabled;
}

export async function createHeadlessApiToken(clientName: string): Promise<{
  id: string;
  clientName: string;
  token: string;
  tokenPrefix: string;
}> {
  const cleanName = clientName.trim().slice(0, 32) || 'HeadlessClient';
  const slugTag = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'client';
  const rawSecret = crypto.randomBytes(20).toString('hex');
  const fullToken = `${HEADLESS_API_TOKEN_PREFIX}${slugTag}_${rawSecret}`;
  const tokenPrefix = `${fullToken.slice(0, 16)}...${fullToken.slice(-4)}`;
  const id = `htok_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  await updateJsonLocked<HeadlessApiConfigData>(
    DATA_PATHS.headlessApiConfigFile,
    DEFAULT_HEADLESS_API_CONFIG,
    (curr) => {
      const tokens = Array.isArray(curr.tokens) ? curr.tokens : [];
      tokens.push({
        id,
        clientName: cleanName,
        tokenPrefix,
        tokenHash: sha256Hex(fullToken),
        encryptedToken: encryptSecret(fullToken),
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
      });
      return { ...curr, tokens };
    }
  );

  return { id, clientName: cleanName, token: fullToken, tokenPrefix };
}

export async function revokeHeadlessApiToken(tokenId: string): Promise<void> {
  await updateJsonLocked<HeadlessApiConfigData>(
    DATA_PATHS.headlessApiConfigFile,
    DEFAULT_HEADLESS_API_CONFIG,
    (curr) => ({
      ...curr,
      tokens: (curr.tokens || []).filter((t) => t.id !== tokenId),
    })
  );
}

export async function verifyHeadlessApiBearerToken(authHeader: string | null): Promise<{
  valid: boolean;
  statusCode?: 401 | 403;
  reason?: string;
  clientName?: string;
  tokenId?: string;
}> {
  const cfg = await getHeadlessApiConfig();
  if (!cfg.enabled) {
    return {
      valid: false,
      statusCode: 403,
      reason: 'Headless API 当前未在后台启用',
    };
  }
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      valid: false,
      statusCode: 401,
      reason: '缺少 Authorization: Bearer <token> 凭证',
    };
  }
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken || !rawToken.startsWith(HEADLESS_API_TOKEN_PREFIX)) {
    return {
      valid: false,
      statusCode: 401,
      reason: '无效或非 Headless API 专用的访问令牌',
    };
  }
  const incomingHash = sha256Hex(rawToken);
  const matched = cfg.tokens.find((t) => constantTimeEqualHex(t.tokenHash, incomingHash));
  if (!matched) {
    return {
      valid: false,
      statusCode: 401,
      reason: '无效或已吊销的 Headless API 访问令牌',
    };
  }
  return { valid: true, clientName: matched.clientName, tokenId: matched.id };
}

export async function recordHeadlessApiCallLog(
  entry: Omit<HeadlessApiCallLogEntry, 'id' | 'timestamp'> & { tokenId?: string }
): Promise<void> {
  await updateJsonLocked<HeadlessApiConfigData>(
    DATA_PATHS.headlessApiConfigFile,
    DEFAULT_HEADLESS_API_CONFIG,
    (curr) => {
      const tokens = Array.isArray(curr.tokens) ? curr.tokens : [];
      if (entry.tokenId) {
        const tok = tokens.find((t) => t.id === entry.tokenId);
        if (tok) tok.lastUsedAt = new Date().toISOString();
      }
      const recentCalls = [
        {
          id: `hcall_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          timestamp: new Date().toISOString(),
          clientName: entry.clientName,
          endpoint: entry.endpoint,
          status: entry.status,
          durationMs: entry.durationMs,
          summary: entry.summary,
        },
        ...(curr.recentCalls || []),
      ].slice(0, 50);
      return { ...curr, tokens, recentCalls };
    }
  );
}
