import fs from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { DATA_PATHS } from '../env';
import { fileMutex, readJsonIfExists } from './atomic';
import type { DraftSessionData, PostItem, PostMediaItem } from './types';

const MEDIA_PREFIX = '/media/';
const MEDIA_URL_IN_TEXT_RE = /\/media\/[a-zA-Z0-9._\-/%]+/g;

/**
 * Normalizes a local media URL (`/media/...`) by stripping query/hash and returning null for non-local URLs.
 */
export function normalizeLocalMediaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().split(/[?#]/)[0];
  if (!trimmed.startsWith(MEDIA_PREFIX) || trimmed.length <= MEDIA_PREFIX.length) return null;
  return trimmed;
}

/**
 * Resolves a `/media/...` URL to a safe absolute file path strictly inside `DATA_PATHS.mediaDir`.
 */
export function resolveSafeMediaDiskPath(urlPath: string): string | null {
  const norm = normalizeLocalMediaUrl(urlPath);
  if (!norm) return null;
  let rel: string;
  try {
    rel = decodeURIComponent(norm.slice(MEDIA_PREFIX.length));
  } catch (err) {
    void err;
    return null;
  }
  if (!rel || rel.includes('\0')) return null;
  const mediaRoot = path.resolve(DATA_PATHS.mediaDir);
  const abs = path.resolve(mediaRoot, rel);
  if (abs === mediaRoot || !abs.startsWith(mediaRoot + path.sep)) return null;
  return abs;
}

export function extractMediaUrlsFromText(text: string): string[] {
  const matches = String(text || '').match(MEDIA_URL_IN_TEXT_RE) || [];
  const out: string[] = [];
  for (const m of matches) {
    const norm = normalizeLocalMediaUrl(m.replace(/[)'"`.,;:\]]+$/, ''));
    if (norm) out.push(norm);
  }
  return out;
}

function collectFromMediaItems(items: PostMediaItem[] | undefined, sink: Set<string>): void {
  if (!Array.isArray(items)) return;
  for (const item of items) {
    if (!item) continue;
    const src = normalizeLocalMediaUrl(item.src);
    if (src) sink.add(src);
    const thumbSrc = normalizeLocalMediaUrl(item.thumbSrc);
    if (thumbSrc) sink.add(thumbSrc);
    const poster = normalizeLocalMediaUrl(item.poster);
    if (poster) sink.add(poster);
  }
}

export function extractPostMediaUrls(post: Partial<PostItem> | null | undefined): string[] {
  if (!post) return [];
  const refs = new Set<string>();
  collectFromMediaItems(post.media, refs);
  if (Array.isArray(post.linkCards)) {
    for (const card of post.linkCards) {
      const img = normalizeLocalMediaUrl(card?.image);
      if (img) refs.add(img);
    }
  }
  if (post.markdown) {
    for (const u of extractMediaUrlsFromText(post.markdown)) refs.add(u);
  }
  return Array.from(refs);
}

export function extractDraftSessionMediaUrls(session: DraftSessionData | null | undefined): string[] {
  if (!session) return [];
  const refs = new Set<string>();
  if (Array.isArray(session.messages)) {
    for (const msg of session.messages) {
      collectFromMediaItems(msg?.media, refs);
      if (msg?.text) {
        for (const u of extractMediaUrlsFromText(msg.text)) refs.add(u);
      }
    }
  }
  if (session.drafts && typeof session.drafts === 'object') {
    for (const draft of Object.values(session.drafts)) {
      if (!draft) continue;
      collectFromMediaItems(draft.media, refs);
      if (draft.markdown) {
        for (const u of extractMediaUrlsFromText(draft.markdown)) refs.add(u);
      }
    }
  }
  return Array.from(refs);
}

async function collectAllActiveMediaRefs(): Promise<Set<string>> {
  const active = new Set<string>();

  // 1. All published/private posts on disk
  try {
    const entries = await fs.readdir(DATA_PATHS.postsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      try {
        const raw = await fs.readFile(path.join(DATA_PATHS.postsDir, entry.name), 'utf-8');
        const parsed = matter(raw);
        const data = (parsed.data || {}) as Record<string, unknown>;
        collectFromMediaItems(data.media as PostMediaItem[] | undefined, active);
        const singleImg = normalizeLocalMediaUrl(data.image);
        if (singleImg) active.add(singleImg);
        if (Array.isArray(data.linkCards)) {
          for (const c of data.linkCards as Array<{ image?: string }>) {
            const img = normalizeLocalMediaUrl(c?.image);
            if (img) active.add(img);
          }
        }
        for (const u of extractMediaUrlsFromText(parsed.content || '')) active.add(u);
      } catch (err) {
        void err;
      }
    }
  } catch (err) {
    void err;
  }

  // 2. All remaining draft sessions on disk
  try {
    const entries = await fs.readdir(DATA_PATHS.draftsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const session = await readJsonIfExists<DraftSessionData | null>(
        path.join(DATA_PATHS.draftsDir, entry.name),
        null
      );
      for (const u of extractDraftSessionMediaUrls(session)) active.add(u);
    }
  } catch (err) {
    void err;
  }

  // 3. Site config (Favicon sealImage)
  const siteCfg = await readJsonIfExists<{ sealImage?: string | null } | null>(
    DATA_PATHS.siteConfigFile,
    null
  );
  const seal = normalizeLocalMediaUrl(siteCfg?.sealImage);
  if (seal) active.add(seal);

  // 4. Custom themes (porchArt.imageUrl)
  try {
    const entries = await fs.readdir(DATA_PATHS.themesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const theme = await readJsonIfExists<{ porchArt?: { imageUrl?: string } } | null>(
        path.join(DATA_PATHS.themesDir, entry.name),
        null
      );
      const artImg = normalizeLocalMediaUrl(theme?.porchArt?.imageUrl);
      if (artImg) active.add(artImg);
    }
  } catch (err) {
    void err;
  }

  return active;
}

/**
 * Safely deletes candidate `/media/...` files ONLY when no post, draft session, site config,
 * or custom theme still references them.
 */
export async function cleanupUnreferencedMedia(
  candidateUrls: string[]
): Promise<{ deleted: string[]; kept: string[] }> {
  const expanded = new Set<string>();
  for (const raw of candidateUrls) {
    const norm = normalizeLocalMediaUrl(raw);
    if (!norm) continue;
    expanded.add(norm);
    // Always pair original image URLs with their deterministic companion `.thumb.webp`
    // so deleting a post or image never leaves orphaned WebP thumbnails behind.
    if (!norm.endsWith('.thumb.webp')) {
      expanded.add(`${norm}.thumb.webp`);
    }
  }
  const uniqueCandidates = Array.from(expanded);
  if (uniqueCandidates.length === 0) return { deleted: [], kept: [] };

  return fileMutex.runExclusive('media-gc', async () => {
    const active = await collectAllActiveMediaRefs();
    // Protect companion `.thumb.webp` whenever its original file is still referenced anywhere
    for (const activeUrl of Array.from(active)) {
      if (!activeUrl.endsWith('.thumb.webp')) {
        active.add(`${activeUrl}.thumb.webp`);
      }
    }
    const deleted: string[] = [];
    const kept: string[] = [];

    for (const url of uniqueCandidates) {
      if (active.has(url)) {
        kept.push(url);
        continue;
      }
      const absPath = resolveSafeMediaDiskPath(url);
      if (!absPath) continue;
      try {
        await fs.unlink(absPath);
        deleted.push(url);
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          console.warn('[media-gc] failed to unlink:', absPath, (err as Error)?.message || err);
        }
      }
    }

    return { deleted, kept };
  });
}
