import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { SUPPORTED_LOCALES, type SiteLocale } from '../i18n';
import { DATA_PATHS } from '../env';
import { resolveIpRegion } from '../auth/ip-geo';
import { atomicWriteFile, atomicWriteJson, fileMutex, readJsonIfExists, updateJsonLocked } from './atomic';
import {
  constantTimeEqualHex,
  decryptSecret,
  encryptSecret,
  sha256Hex,
  type EncryptedPayload,
} from './crypto';
export {
  ensureAdminConfig,
  initializeAdminPasswordOnce,
  isAdminInitialized,
  updateAdminPassword,
  verifyAdminPassword,
  type AdminAuthRecord,
} from './admin-auth-repo';
import type {
  DraftSessionData,
  GuestsData,
  McpCallLogEntry,
  McpConfigData,
} from './types';
export { LLM_PROVIDER_LIST, PROVIDER_DEFAULTS, PROVIDER_LABELS } from './llm-providers';
export {
  getLLMSettingsDecrypted,
  getLLMSettingsPublic,
  saveLLMSettings,
} from './llm-config-repo';

export const DEFAULT_SYSTEM_PROMPT = `# 博客基调与角色
你是「{siteName}」个人博客的私人编辑与共创伙伴。你所面对的读者并非互联网陌生人，而是 {ownerName} 的朋友与读者。
- 行文须温润、从容、克制，带有纸墨呼吸感与时间沉淀感。
- 先倾听、共创与打磨，再落笔成稿：忠实保留 {ownerName} 的真实时间、器物、天气、地名与观点内核，不代为编造未发生的情节，也不把随口一句闲聊生硬原样照搬成帖子。

# 语言分寸与禁用词清单
- 严禁使用社交媒体常见感叹号堆砌、夸张修饰、营销腔、说教口吻或空洞的抒情升华。
- 禁用词汇示例：「家人们」「绝绝子」「破防」「满满的仪式感」「强烈推荐」「yyds」「灵魂拷问」等网络热词与流量话术。
- 句式宜短而有余韵，适度留白；润色时注重提炼视角、梳理段落节奏与字句凝练度。

# 标签复用与命名总原则
- 每条动态建议匹配 1–2 个标签，优先从既有活跃标签库中复用（如 #日常 #读书 #行路 #光影 #随想 #茶事 #器物），并尊重 {ownerName} 在预览区的手动调整。
- 仅当出现明显新的长期主题（如特定城市游记或专项专题）时，才新增 2–4 字简练中文标签，避免同义词重复分裂。

# 创作与出稿节奏
- 默认直接出草稿：只要 {ownerName} 发来照片、音视频或文档附件，或给出成句随想、记录/发布/备档意图（如「发到博客」「留存」「备用」），首轮即可直接整理润色并生成预览草稿供右侧查看微调，同时在回复里温和说明「如需换角度或设为私密，告诉我再改」。
- 仅纯提问或闲聊时先聊：只有当 {ownerName} 明确说「先聊聊别起草」、或在提问探讨、或未附带任何素材且仅发极短寒暄时，才先聊想法暂不起草。`;

const DEFAULT_SYSTEM_PROMPT_ZH_TW = `# 部落格基調與角色
你是「{siteName}」個人部落格的私人編輯與共創夥伴。你所面對的讀者並非網路陌生人，而是 {ownerName} 的朋友與讀者。
- 行文須溫潤、從容、克制，帶有紙墨呼吸感與時間沉澱感。
- 先傾聽、共創與打磨，再落筆成稿：忠實保留 {ownerName} 的真實時間、器物、天氣、地名與觀點內核，不代為編造未發生的情節，也不把隨口一句閒聊生硬原樣照搬成貼文。

# 語言分寸與禁用詞清單
- 嚴禁使用社群媒體常見驚嘆號堆砌、誇張修飾、行銷腔、說教口吻或空洞的抒情昇華。
- 句式宜短而有餘韻，適度留白；潤飾時注重提煉視角、梳理段落節奏與字句凝練度。

# 標籤複用與命名總原則
- 每條動態建議匹配 1–2 個標籤，優先從既有活躍標籤庫中複用（如 #日常 #讀書 #行路 #光影 #隨想 #茶事 #器物），並尊重 {ownerName} 在預覽區的手動調整。
- 僅當出現明顯新的長期主題時，才新增 2–4 字簡練標籤，避免同義詞重複分裂。

# 創作與出稿節奏
- 預設直接出草稿：只要 {ownerName} 發來照片、音影片或文件附件，或給出成句隨想、記錄/發布/備檔意圖，首輪即可直接整理潤飾並生成預覽草稿供右側查看微調，同時在回覆裡溫和說明「如需換角度或設為私密，告訴我再改」。
- 僅純提問或閒聊時先聊：只有當 {ownerName} 明確說「先聊聊別起草」、或在提問探討、或未附帶任何素材且僅發極短寒暄時，才先聊想法暫不起草。`;

const DEFAULT_SYSTEM_PROMPT_EN = `# Blog Voice & Role
You are the personal editor and writing partner for "{siteName}", a quiet personal blog written by {ownerName} for friends and thoughtful readers—not for algorithmic social feeds.
- Keep the prose warm, calm, restrained, and unhurried.
- Preserve {ownerName}'s real facts, dates, places, objects, and point of view faithfully. Never fabricate events or details, and never paste raw chat fragments verbatim without shaping them into readable prose.

# Tone & Style Guardrails
- Avoid clickbait, exclamation-mark stacks, hype, marketing clichés, preachy conclusions, and hollow AI filler ("In conclusion", "It is worth noting", "delve into", "tapestry").
- Prefer crisp sentences, breathing room, clear structure, and natural endings.

# Tagging Guidelines
- Suggest 1–2 tags per post, strongly preferring existing tags from the site's active tag pool and respecting any manual edits {ownerName} makes in the preview drawer.
- Only introduce a concise new tag when a distinct recurring theme appears; avoid near-duplicate synonyms.

# Drafting Cadence
- Draft proactively by default: whenever {ownerName} shares photos, audio/video, attachments, links, or a clear thought/note/publishing intent, organize and polish it into a preview draft on the first turn, and briefly note that you can adjust the angle or mark it private on request.
- Discuss first only when {ownerName} explicitly asks to brainstorm without drafting, asks a pure question, or sends a brief greeting with no material.`;

export function getDefaultSystemPrompt(locale: SiteLocale = 'zh-CN'): string {
  if (locale === 'en') return DEFAULT_SYSTEM_PROMPT_EN;
  if (locale === 'zh-TW') return DEFAULT_SYSTEM_PROMPT_ZH_TW;
  return DEFAULT_SYSTEM_PROMPT;
}

export function isBuiltinDefaultSystemPrompt(rawContent: string): boolean {
  const normalized = String(rawContent || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return false;
  return SUPPORTED_LOCALES.some(
    (loc) => getDefaultSystemPrompt(loc).replace(/\r\n/g, '\n').trim() === normalized
  );
}

export async function migrateSystemPromptForLocale(nextLocale: SiteLocale): Promise<boolean> {
  return fileMutex.runExclusive(DATA_PATHS.systemPromptFile, async () => {
    try {
      const current = await fs.readFile(DATA_PATHS.systemPromptFile, 'utf-8');
      if (!isBuiltinDefaultSystemPrompt(current)) return false;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
    }
    await atomicWriteFile(DATA_PATHS.systemPromptFile, getDefaultSystemPrompt(nextLocale) + '\n');
    return true;
  });
}

export function normalizeGuestName(raw: string): string {
  const cleaned = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  // Ignore case for ASCII/Latin letters, preserve Chinese characters intact
  return cleaned.toLowerCase();
}

export async function getSystemPrompt(): Promise<string> {
  try {
    return await fs.readFile(DATA_PATHS.systemPromptFile, 'utf-8');
  } catch {
    await atomicWriteFile(DATA_PATHS.systemPromptFile, DEFAULT_SYSTEM_PROMPT + '\n');
    return DEFAULT_SYSTEM_PROMPT;
  }
}

export async function saveSystemPrompt(content: string): Promise<string> {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error('全局提示词不能为空');
  }
  await fileMutex.runExclusive(DATA_PATHS.systemPromptFile, async () => {
    await atomicWriteFile(DATA_PATHS.systemPromptFile, trimmed + '\n');
  });
  return trimmed;
}

/* ==================== Guests Whitelist, Knocks & Banned IPs ==================== */
const DEFAULT_GUESTS: GuestsData = {
  whitelist: [],
  pendingKnocks: [],
  bannedIps: [],
};

const MAX_PENDING_PER_IP = 2; // 单 IP 同时最多在待应门队列保留 2 条未审记录，防止换名占满列表
const MAX_TOTAL_PENDING_KNOCKS = 50; // 全局待应门队列安全上限
const STALE_KNOCK_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天自动淘汰陈旧未审记录

function normalizeGuestsShape(raw: GuestsData): GuestsData {
  const whitelist = Array.isArray(raw.whitelist) ? raw.whitelist : [];
  const bannedIps = Array.isArray(raw.bannedIps) ? raw.bannedIps : [];
  const pendingKnocks = (Array.isArray(raw.pendingKnocks) ? raw.pendingKnocks : []).map((k) => {
    // Non-destructively enrich legacy seed demo records so existing dev data displays Stitch v11 fields
    if (k.id === 'knk_seed_1' && !k.ip) {
      return { ...k, count: k.count || 2, region: '浙江 · 杭州', ip: '115.236.48.12' };
    }
    if (k.id === 'knk_seed_2' && !k.ip) {
      return { ...k, count: k.count || 1, region: '上海', ip: '101.86.114.95' };
    }
    return k;
  });
  return { whitelist, pendingKnocks, bannedIps };
}

let guestsCache: { filePath: string; mtimeMs: number; size: number; data: GuestsData } | null = null;

export async function getGuestsData(): Promise<GuestsData> {
  const filePath = DATA_PATHS.guestsFile;
  try {
    const st = await fs.stat(filePath);
    if (
      guestsCache &&
      guestsCache.filePath === filePath &&
      guestsCache.mtimeMs === st.mtimeMs &&
      guestsCache.size === st.size
    ) {
      return guestsCache.data;
    }
    const raw = JSON.parse(await fs.readFile(filePath, 'utf-8')) as GuestsData;
    const normalized = normalizeGuestsShape(raw);
    guestsCache = { filePath, mtimeMs: st.mtimeMs, size: st.size, data: normalized };
    return normalized;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return normalizeGuestsShape(structuredClone(DEFAULT_GUESTS));
    }
    throw err;
  }
}

export async function isGuestIpBanned(ip: string): Promise<boolean> {
  const cleanIp = (ip || '').trim();
  if (!cleanIp) return false;
  const data = await getGuestsData();
  return (data.bannedIps || []).some((b) => b.ip === cleanIp);
}

export async function findWhitelistedFriendRecord(
  rawInput: string
): Promise<GuestsData['whitelist'][number] | null> {
  const norm = normalizeGuestName(rawInput);
  if (!norm) return null;
  const data = await getGuestsData();
  return data.whitelist.find((w) => w.normalized === norm) || null;
}

export async function findWhitelistedFriend(rawInput: string): Promise<string | null> {
  const hit = await findWhitelistedFriendRecord(rawInput);
  return hit ? hit.name : null;
}

export async function recordGuestKnock(
  rawName: string,
  meta?: { ip?: string; region?: string }
): Promise<void> {
  const display = rawName.normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, 24);
  const norm = normalizeGuestName(display);
  if (!norm) {
    throw new Error('请输入您的名字');
  }

  const cleanIp = meta?.ip?.trim() || undefined;
  const cleanRegion = meta?.region?.trim() || undefined;

  await updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    // 1. 已在白名单或处于 IP 黑名单中则静默忽略，不污染待应门队列
    if (curr.whitelist.some((w) => w.normalized === norm)) {
      return curr;
    }
    if (cleanIp && (curr.bannedIps || []).some((b) => b.ip === cleanIp)) {
      return curr;
    }

    // 2. 自动清理超过 30 天的陈旧未处理记录（保留演示 seed 项）
    curr.pendingKnocks = curr.pendingKnocks.filter((k) => {
      if (k.id.startsWith('knk_seed_')) return true;
      const ts = new Date(k.knockedAt).getTime();
      return !Number.isFinite(ts) || now - ts <= STALE_KNOCK_TTL_MS;
    });

    // 3. 同名叩门自动合并：仅刷新时间、IP/地域与叩门次数，并置顶
    const existingIdx = curr.pendingKnocks.findIndex((k) => k.normalized === norm);
    if (existingIdx !== -1) {
      const [existing] = curr.pendingKnocks.splice(existingIdx, 1);
      existing.knockedAt = nowIso;
      existing.count = (existing.count || 1) + 1;
      if (cleanIp) existing.ip = cleanIp;
      if (cleanRegion) existing.region = cleanRegion;
      curr.pendingKnocks.unshift(existing);
      return curr;
    }

    // 4. 单 IP 待审数量封顶：若该 IP 已有 >= 2 条不同名字的待审记录，合并替换其最早一条，防止单 IP 换名刷屏
    if (cleanIp) {
      const sameIpIndices: number[] = [];
      curr.pendingKnocks.forEach((k, idx) => {
        if (k.ip === cleanIp) sameIpIndices.push(idx);
      });
      if (sameIpIndices.length >= MAX_PENDING_PER_IP) {
        const oldestIdx = sameIpIndices[sameIpIndices.length - 1];
        const prevCount = curr.pendingKnocks[oldestIdx]?.count || 1;
        curr.pendingKnocks.splice(oldestIdx, 1);
        curr.pendingKnocks.unshift({
          id: `knk_${now}_${crypto.randomBytes(2).toString('hex')}`,
          name: display,
          normalized: norm,
          knockedAt: nowIso,
          count: prevCount + 1,
          ip: cleanIp,
          region: cleanRegion,
        });
        return curr;
      }
    }

    // 5. 新增待应门记录并执行全局队列容量上限保护
    curr.pendingKnocks.unshift({
      id: `knk_${now}_${crypto.randomBytes(2).toString('hex')}`,
      name: display,
      normalized: norm,
      knockedAt: nowIso,
      count: 1,
      ip: cleanIp,
      region: cleanRegion,
    });

    if (curr.pendingKnocks.length > MAX_TOTAL_PENDING_KNOCKS) {
      curr.pendingKnocks = curr.pendingKnocks.slice(0, MAX_TOTAL_PENDING_KNOCKS);
    }

    return curr;
  });
}

export async function approveGuestKnock(knockIdOrName: string): Promise<GuestsData> {
  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    const idx = curr.pendingKnocks.findIndex(
      (k) => k.id === knockIdOrName || k.normalized === normalizeGuestName(knockIdOrName)
    );
    if (idx === -1) return curr;
    const [knock] = curr.pendingKnocks.splice(idx, 1);
    if (!curr.whitelist.some((w) => w.normalized === knock.normalized)) {
      curr.whitelist.unshift({
        name: knock.name,
        normalized: knock.normalized,
        addedAt: new Date().toISOString(),
        source: 'approved',
      });
    }
    return curr;
  });
}

export async function ignoreGuestKnock(knockId: string): Promise<GuestsData> {
  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    curr.pendingKnocks = curr.pendingKnocks.filter((k) => k.id !== knockId);
    return curr;
  });
}

export async function ignoreAllGuestKnocks(): Promise<GuestsData> {
  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    curr.pendingKnocks = [];
    return curr;
  });
}

export async function banGuestIp(params: { ip?: string; knockId?: string }): Promise<GuestsData> {
  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    const targetKnock = params.knockId
      ? curr.pendingKnocks.find((k) => k.id === params.knockId)
      : undefined;
    const targetIp = (params.ip || targetKnock?.ip || '').trim();

    if (targetIp) {
      const bannedIps = curr.bannedIps || [];
      if (!bannedIps.some((b) => b.ip === targetIp)) {
        bannedIps.unshift({
          ip: targetIp,
          region: targetKnock?.region,
          reasonName: targetKnock?.name,
          bannedAt: new Date().toISOString(),
        });
      }
      curr.bannedIps = bannedIps;
      // 同步清理该被封禁 IP 名下的所有待应门申请
      curr.pendingKnocks = curr.pendingKnocks.filter((k) => k.ip !== targetIp);
    } else if (params.knockId) {
      curr.pendingKnocks = curr.pendingKnocks.filter((k) => k.id !== params.knockId);
    }

    return curr;
  });
}

export async function banGuestIpAutomated(params: {
  ip: string;
  triggerReason: string;
}): Promise<GuestsData> {
  const targetIp = (params.ip || '').trim();
  if (!targetIp) return getGuestsData();
  const region = await resolveIpRegion(targetIp);

  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    const bannedIps = curr.bannedIps || [];
    const existing = bannedIps.find((b) => b.ip === targetIp);
    if (existing) {
      if (!existing.triggerReason && params.triggerReason) {
        existing.triggerReason = params.triggerReason;
      }
      if (!existing.region && region) {
        existing.region = region;
      }
    } else {
      bannedIps.unshift({
        ip: targetIp,
        region,
        triggerReason: params.triggerReason,
        bannedAt: new Date().toISOString(),
      });
    }
    curr.bannedIps = bannedIps;
    curr.pendingKnocks = curr.pendingKnocks.filter((k) => k.ip !== targetIp);
    return curr;
  });
}

export async function unbanGuestIp(ip: string): Promise<GuestsData> {
  const cleanIp = (ip || '').trim();
  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    curr.bannedIps = (curr.bannedIps || []).filter((b) => b.ip !== cleanIp);
    return curr;
  });
}

export async function addGuestToWhitelist(rawName: string): Promise<GuestsData> {
  const display = rawName.normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, 32);
  const norm = normalizeGuestName(display);
  if (!norm) {
    throw new Error('请输入有效的老友名字');
  }

  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    curr.pendingKnocks = curr.pendingKnocks.filter((k) => k.normalized !== norm);
    const existing = curr.whitelist.find((w) => w.normalized === norm);
    if (existing) {
      existing.name = display;
      return curr;
    }
    curr.whitelist.unshift({
      name: display,
      normalized: norm,
      addedAt: new Date().toISOString(),
      source: 'manual',
    });
    return curr;
  });
}

export async function removeGuestFromWhitelist(rawNameOrNormalized: string): Promise<GuestsData> {
  const norm = normalizeGuestName(rawNameOrNormalized);
  return updateJsonLocked<GuestsData>(DATA_PATHS.guestsFile, DEFAULT_GUESTS, (rawCurr) => {
    const curr = normalizeGuestsShape(rawCurr);
    curr.whitelist = curr.whitelist.filter((w) => w.normalized !== norm);
    return curr;
  });
}

/* ==================== Remote MCP Tokens & Call Logs ==================== */
const DEFAULT_MCP_CONFIG: McpConfigData = {
  enabled: true,
  tokens: [],
  recentCalls: [],
};

export async function getMcpConfig(): Promise<McpConfigData> {
  const data = await readJsonIfExists<McpConfigData>(DATA_PATHS.mcpConfigFile, DEFAULT_MCP_CONFIG);
  return data;
}

export async function getMcpAdminView(): Promise<{
  enabled: boolean;
  tokens: Array<{
    id: string;
    clientName: string;
    tokenPrefix: string;
    plainToken: string;
    createdAt: string;
    lastUsedAt?: string | null;
  }>;
  recentCalls: McpCallLogEntry[];
}> {
  const cfg = await getMcpConfig();
  return {
    enabled: cfg.enabled,
    tokens: cfg.tokens.map((t) => ({
      id: t.id,
      clientName: t.clientName,
      tokenPrefix: t.tokenPrefix,
      plainToken: decryptSecret(t.encryptedToken),
      createdAt: t.createdAt,
      lastUsedAt: t.lastUsedAt,
    })),
    recentCalls: cfg.recentCalls || [],
  };
}

export async function setMcpEnabled(enabled: boolean): Promise<boolean> {
  const updated = await updateJsonLocked<McpConfigData>(
    DATA_PATHS.mcpConfigFile,
    DEFAULT_MCP_CONFIG,
    (curr) => ({ ...curr, enabled })
  );
  return updated.enabled;
}

export async function createMcpToken(clientName: string): Promise<{
  id: string;
  clientName: string;
  token: string;
  tokenPrefix: string;
}> {
  const cleanName = clientName.trim().slice(0, 32) || 'CustomAgent';
  const slugTag = cleanName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'agent';
  const rawSecret = crypto.randomBytes(18).toString('hex');
  const fullToken = `mcp_sk_${slugTag}_${rawSecret}`;
  const tokenPrefix = `${fullToken.slice(0, 16)}...${fullToken.slice(-4)}`;
  const id = `tok_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  await updateJsonLocked<McpConfigData>(DATA_PATHS.mcpConfigFile, DEFAULT_MCP_CONFIG, (curr) => {
    curr.tokens.push({
      id,
      clientName: cleanName,
      tokenPrefix,
      tokenHash: sha256Hex(fullToken),
      encryptedToken: encryptSecret(fullToken),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    });
    return curr;
  });

  return { id, clientName: cleanName, token: fullToken, tokenPrefix };
}

export async function revokeMcpToken(tokenId: string): Promise<void> {
  await updateJsonLocked<McpConfigData>(DATA_PATHS.mcpConfigFile, DEFAULT_MCP_CONFIG, (curr) => {
    curr.tokens = curr.tokens.filter((t) => t.id !== tokenId);
    return curr;
  });
}

export async function verifyMcpBearerToken(
  authHeader: string | null
): Promise<{ valid: boolean; reason?: string; clientName?: string; tokenId?: string }> {
  const cfg = await getMcpConfig();
  if (!cfg.enabled) {
    return { valid: false, reason: 'MCP 服务当前已在后台暂停' };
  }
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, reason: '缺少 Authorization: Bearer <token> 凭证' };
  }
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken) {
    return { valid: false, reason: 'Bearer Token 为空' };
  }
  const incomingHash = sha256Hex(rawToken);
  const matched = cfg.tokens.find((t) => constantTimeEqualHex(t.tokenHash, incomingHash));
  if (!matched) {
    return { valid: false, reason: '无效或已吊销的 MCP 访问令牌' };
  }
  return { valid: true, clientName: matched.clientName, tokenId: matched.id };
}

export async function recordMcpCallLog(entry: Omit<McpCallLogEntry, 'id' | 'timestamp'> & { tokenId?: string }): Promise<void> {
  await updateJsonLocked<McpConfigData>(DATA_PATHS.mcpConfigFile, DEFAULT_MCP_CONFIG, (curr) => {
    if (entry.tokenId) {
      const tok = curr.tokens.find((t) => t.id === entry.tokenId);
      if (tok) tok.lastUsedAt = new Date().toISOString();
    }
    curr.recentCalls = [
      {
        id: `call_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        timestamp: new Date().toISOString(),
        clientName: entry.clientName,
        toolName: entry.toolName,
        status: entry.status,
        durationMs: entry.durationMs,
        summary: entry.summary,
      },
      ...(curr.recentCalls || []),
    ].slice(0, 50);
    return curr;
  });
}

/* ==================== Draft Sessions Storage (re-exported from draft-sessions-repo) ==================== */
export {
  clearUnpublishedDraftSessions,
  deleteDraftSession,
  draftSessionExists,
  getDraftSession,
  listUnpublishedDraftSessions,
  markDraftSessionPublished,
  saveDraftSession,
} from './draft-sessions-repo';
