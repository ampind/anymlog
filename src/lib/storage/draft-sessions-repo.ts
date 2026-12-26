import fs from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { DATA_PATHS } from '../env';
import { atomicWriteJson, fileMutex, readJsonIfExists } from './atomic';
import { cleanupUnreferencedMedia, extractDraftSessionMediaUrls } from './media-gc';
import { normalizeRelatedSlugs, normalizeVisibility, serializePostMarkdown, toShanghaiDateParts } from './posts-repo';
import type {
  ChatTurnMessage,
  DraftPublishedMeta,
  DraftSessionData,
  DraftSessionSummary,
  DraftVersion,
  PostMediaItem,
  PostVisibility,
} from './types';

const STALE_PUBLISHED_MS = 7 * 24 * 60 * 60 * 1000;

export function sanitizeDraftSessionId(sessionId: string): string {
  return sessionId.replace(/[^a-zA-Z0-9-_]/g, '').slice(0, 80);
}

function getDraftFilePath(safeId: string): string {
  return path.join(DATA_PATHS.draftsDir, `${safeId}.json`);
}

export async function draftSessionExists(sessionId: string): Promise<boolean> {
  const safeId = sanitizeDraftSessionId(sessionId);
  if (!safeId) return false;
  try {
    await fs.access(getDraftFilePath(safeId));
    return true;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return false;
    throw err;
  }
}

function emptyDraftSession(safeId: string): DraftSessionData {
  return {
    sessionId: safeId,
    editingSlug: null,
    messages: [],
    drafts: {},
    latestVersion: null,
    published: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function getDraftSession(sessionId: string): Promise<DraftSessionData> {
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const safeId = sanitizeDraftSessionId(sessionId);
  const filePath = getDraftFilePath(safeId);
  return readJsonIfExists<DraftSessionData>(filePath, emptyDraftSession(safeId));
}

export async function saveDraftSession(session: DraftSessionData): Promise<void> {
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const safeId = sanitizeDraftSessionId(session.sessionId);
  if (!safeId) return;
  const filePath = getDraftFilePath(safeId);
  session.sessionId = safeId;
  session.updatedAt = new Date().toISOString();
  await fileMutex.runExclusive(filePath, async () => {
    await atomicWriteJson(filePath, session);
  });
}

export async function deleteDraftSession(sessionId: string): Promise<boolean> {
  const safeId = sanitizeDraftSessionId(sessionId);
  if (!safeId) return false;
  const filePath = getDraftFilePath(safeId);
  const { deleted, mediaCandidates } = await fileMutex.runExclusive(filePath, async () => {
    const existing = await readJsonIfExists<DraftSessionData | null>(filePath, null);
    const candidates = extractDraftSessionMediaUrls(existing);
    try {
      await fs.unlink(filePath);
      return { deleted: true, mediaCandidates: candidates };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return { deleted: false, mediaCandidates: [] as string[] };
      }
      throw err;
    }
  });
  if (deleted && mediaCandidates.length > 0) {
    await cleanupUnreferencedMedia(mediaCandidates);
  }
  return deleted;
}

export async function pruneExpiredPublishedSessions(): Promise<number> {
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const entries = await fs.readdir(DATA_PATHS.draftsDir);
  const now = Date.now();
  let removed = 0;
  for (const file of entries) {
    if (!file.endsWith('.json')) continue;
    const data = await readJsonIfExists<DraftSessionData | null>(
      path.join(DATA_PATHS.draftsDir, file),
      null
    );
    if (!data?.sessionId || !data.published) continue;
    const updatedMs = new Date(data.updatedAt || data.published.publishedAt || 0).getTime();
    if (Number.isFinite(updatedMs) && now - updatedMs > STALE_PUBLISHED_MS) {
      if (await deleteDraftSession(data.sessionId)) removed += 1;
    }
  }
  return removed;
}

export async function deletePublishedSessionsForSlug(slug: string): Promise<number> {
  const target = String(slug || '').trim();
  if (!target) return 0;
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const entries = await fs.readdir(DATA_PATHS.draftsDir);
  let removed = 0;
  for (const file of entries) {
    if (!file.endsWith('.json')) continue;
    const data = await readJsonIfExists<DraftSessionData | null>(
      path.join(DATA_PATHS.draftsDir, file),
      null
    );
    if (data?.sessionId && data.published?.slug === target) {
      if (await deleteDraftSession(data.sessionId)) removed += 1;
    }
  }
  return removed;
}

export function buildPublishedReceiptText(meta: DraftPublishedMeta): string {
  if (meta.isUpdate) {
    return '修订已保存，网站页面已同步更新。';
  }
  if (meta.visibility === 'private') {
    return '已保存为私密内容，仅自己可见。';
  }
  return '已发布，收录进网站列表。';
}

export async function commitAgentTurnToDraftSession(
  sessionId: string,
  turn: {
    editingSlug?: string | null;
    userMessage: ChatTurnMessage;
    assistantMessage: ChatTurnMessage;
    emittedDraft?: DraftVersion;
  }
): Promise<DraftSessionData> {
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const safeId = sanitizeDraftSessionId(sessionId);
  if (!safeId) return emptyDraftSession('invalid');
  const filePath = getDraftFilePath(safeId);

  return fileMutex.runExclusive(filePath, async () => {
    const latest = await readJsonIfExists<DraftSessionData>(filePath, emptyDraftSession(safeId));
    if (turn.editingSlug) {
      latest.editingSlug = turn.editingSlug;
    }
    latest.messages.push(turn.userMessage, turn.assistantMessage);
    if (turn.emittedDraft) {
      if (!latest.initialAiMarkdown && turn.emittedDraft.markdown) {
        latest.initialAiMarkdown = turn.emittedDraft.markdown;
      }
      latest.drafts[turn.emittedDraft.version] = turn.emittedDraft;
      latest.latestVersion = turn.emittedDraft.version;
    }
    latest.sessionId = safeId;
    latest.updatedAt = new Date().toISOString();
    await atomicWriteJson(filePath, latest);
    return latest;
  });
}

export async function markDraftSessionPublished(
  sessionId: string,
  meta: DraftPublishedMeta
): Promise<{ session: DraftSessionData; receiptMessage: ChatTurnMessage }> {
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const safeId = sanitizeDraftSessionId(sessionId);
  const filePath = getDraftFilePath(safeId);

  return fileMutex.runExclusive(filePath, async () => {
    const session = await readJsonIfExists<DraftSessionData>(filePath, emptyDraftSession(safeId));
    const isUpdate = Boolean(meta.isUpdate || session.editingSlug);
    const fullMeta: DraftPublishedMeta = { ...meta, isUpdate };
    const receiptMessage: ChatTurnMessage = {
      id: `msg_${Date.now()}_pub`,
      role: 'assistant',
      text: buildPublishedReceiptText(fullMeta),
      publishedPost: fullMeta,
      createdAt: fullMeta.publishedAt || new Date().toISOString(),
    };
    session.published = fullMeta;
    session.messages.push(receiptMessage);
    session.updatedAt = new Date().toISOString();
    await atomicWriteJson(filePath, session);
    return { session, receiptMessage };
  });
}

function deriveDraftSummaryTitle(session: DraftSessionData): string {
  const latestDraft = session.latestVersion ? session.drafts[session.latestVersion] : undefined;
  if (latestDraft?.title?.trim()) {
    return latestDraft.title.trim().slice(0, 36);
  }
  if (latestDraft?.markdown?.trim()) {
    const clean = latestDraft.markdown.replace(/[#>*`[\]()\n\r]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean) return clean.slice(0, 32);
  }
  const firstUser = session.messages.find((m) => m.role === 'user');
  if (firstUser?.text?.trim()) {
    const clean = firstUser.text.replace(/\s+/g, ' ').trim();
    if (clean) return clean.slice(0, 32);
  }
  const firstMedia = firstUser?.media?.[0] || latestDraft?.media?.[0];
  if (firstMedia) {
    const name = firstMedia.name || firstMedia.title || '媒体素材';
    return `附件草稿 · ${name}`.slice(0, 32);
  }
  return '未命名草稿';
}

export async function listUnpublishedDraftSessions(limit = 15): Promise<DraftSessionSummary[]> {
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const entries = await fs.readdir(DATA_PATHS.draftsDir);
  const files = entries.filter((f) => f.endsWith('.json'));

  const now = Date.now();
  const summaries: DraftSessionSummary[] = [];

  for (const file of files) {
    const filePath = path.join(DATA_PATHS.draftsDir, file);
    const data = await readJsonIfExists<DraftSessionData | null>(filePath, null);
    if (!data || !data.sessionId) continue;

    // Clean up stale published sessions (>7 days) silently
    if (data.published) {
      const updatedMs = new Date(data.updatedAt || data.published.publishedAt || 0).getTime();
      if (Number.isFinite(updatedMs) && now - updatedMs > STALE_PUBLISHED_MS) {
        await deleteDraftSession(data.sessionId);
      }
      continue;
    }

    // Skip empty sessions with no messages and no drafts
    if ((data.messages?.length || 0) === 0 && Object.keys(data.drafts || {}).length === 0) {
      continue;
    }

    const latestDraft = data.latestVersion ? data.drafts?.[data.latestVersion] : undefined;
    summaries.push({
      sessionId: data.sessionId,
      title: deriveDraftSummaryTitle(data),
      messageCount: data.messages?.length || 0,
      latestVersion: data.latestVersion || null,
      skill: latestDraft?.skill || null,
      visibility: latestDraft?.visibility === 'private' ? 'private' : 'public',
      isEditing: Boolean(data.editingSlug),
      updatedAt: data.updatedAt || new Date().toISOString(),
    });
  }

  summaries.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return summaries.slice(0, limit);
}

export async function clearUnpublishedDraftSessions(): Promise<number> {
  const list = await listUnpublishedDraftSessions(200);
  let removed = 0;
  for (const item of list) {
    if (await deleteDraftSession(item.sessionId)) {
      removed += 1;
    }
  }
  return removed;
}

export interface DraftVersionPatch {
  rawMarkdownFile?: string;
  title?: string;
  excerpt?: string;
  markdown?: string;
  tags?: string[];
  related?: string[];
  media?: PostMediaItem[];
  visibility?: PostVisibility;
}

export async function updateDraftVersionInSession(
  sessionId: string,
  version: string,
  patch: DraftVersionPatch
): Promise<DraftVersion | null> {
  await fs.mkdir(DATA_PATHS.draftsDir, { recursive: true });
  const safeId = sanitizeDraftSessionId(sessionId);
  if (!safeId) return null;
  const filePath = getDraftFilePath(safeId);

  return fileMutex.runExclusive(filePath, async () => {
    const session = await readJsonIfExists<DraftSessionData>(filePath, emptyDraftSession(safeId));
    const existing = session.drafts?.[version];
    if (!existing) return null;

  let updated: DraftVersion = { ...existing };

  if (typeof patch.rawMarkdownFile === 'string') {
    const parsed = matter(patch.rawMarkdownFile);
    const data = (parsed.data || {}) as Record<string, unknown>;
    const parsedTags = Array.isArray(data.tags)
      ? data.tags.map((t) => String(t).replace(/^#+/, '').trim()).filter(Boolean)
      : existing.tags;
    const parsedMedia = Array.isArray(data.media)
      ? (data.media as PostMediaItem[])
      : existing.media;
    updated = {
      ...existing,
      skill: typeof data.skill === 'string' && data.skill.trim() ? data.skill.trim() : existing.skill,
      visibility: normalizeVisibility(data.visibility),
      title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined,
      excerpt: typeof data.excerpt === 'string' && data.excerpt.trim() ? data.excerpt.trim() : undefined,
      location: typeof data.location === 'string' && data.location.trim() ? data.location.trim() : undefined,
      quoteSource:
        typeof data.quoteSource === 'string' && data.quoteSource.trim()
          ? data.quoteSource.trim()
          : undefined,
      tags: parsedTags.length > 0 ? parsedTags : ['日常'],
      related: normalizeRelatedSlugs(data.related, 4),
      media: parsedMedia,
      markdown: parsed.content.trim(),
      rawMarkdownFile: patch.rawMarkdownFile,
    };
  } else {
    if (typeof patch.title === 'string') {
      updated.title = patch.title.trim() || undefined;
    }
    if (typeof patch.excerpt === 'string') {
      updated.excerpt = patch.excerpt.trim() || undefined;
    }
    if (typeof patch.markdown === 'string') {
      updated.markdown = patch.markdown;
    }
    if (Array.isArray(patch.tags)) {
      const cleanTags = patch.tags.map((t) => String(t).replace(/^#+/, '').trim()).filter(Boolean);
      updated.tags = cleanTags.length > 0 ? cleanTags : ['日常'];
    }
    if (Array.isArray(patch.related)) {
      updated.related = normalizeRelatedSlugs(patch.related, 4);
    }
    if (Array.isArray(patch.media)) {
      updated.media = patch.media;
    }
    if (patch.visibility === 'private' || patch.visibility === 'public') {
      updated.visibility = patch.visibility;
    }

    const nowIso = new Date().toISOString();
    const { year, month, day } = toShanghaiDateParts(updated.createdAt || nowIso);
    const prevParsed = existing.rawMarkdownFile ? matter(existing.rawMarkdownFile) : null;
    const prevData = (prevParsed?.data || {}) as Record<string, unknown>;
    const id = typeof prevData.id === 'string' && prevData.id ? prevData.id : `${year}${month}${day}-${version}`;
    const slug =
      typeof prevData.slug === 'string' && prevData.slug
        ? prevData.slug
        : session.editingSlug || `${updated.skill}-${month}${day}`;

    updated.rawMarkdownFile = serializePostMarkdown({
      id,
      slug,
      skill: updated.skill,
      visibility: updated.visibility,
      createdAt: typeof prevData.createdAt === 'string' ? prevData.createdAt : updated.createdAt || nowIso,
      updatedAt: nowIso,
      tags: updated.tags,
      title: updated.title,
      excerpt: updated.excerpt,
      location: updated.location,
      quoteSource: updated.quoteSource,
      related: updated.related,
      media: updated.media,
      markdown: updated.markdown,
    });
  }

    session.drafts[version] = updated;
    session.updatedAt = new Date().toISOString();
    await atomicWriteJson(filePath, session);
    return updated;
  });
}
