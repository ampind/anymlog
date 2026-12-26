import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import matter from 'gray-matter';
import { DATA_PATHS } from '../env';
import { atomicWriteFile, fileMutex } from './atomic';
import { cleanupUnreferencedMedia, extractPostMediaUrls } from './media-gc';
import type { LinkPreviewCard, PostItem, PostMediaItem, PostVisibility } from './types';

export function normalizeVisibility(raw: unknown): PostVisibility {
  if (raw === 'private') return 'private';
  return 'public';
}

export function stripMarkdownToPlain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1 ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^[#>*\-\d.]+\s+/gm, '')
    .replace(/[*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateReadMinutes(text: string): number {
  const charCount = text.replace(/\s+/g, '').length;
  return Math.max(1, Math.round(charCount / 260));
}

function isValidIanaTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

let configuredSiteTimeZone = '';

export function setConfiguredSiteTimeZone(tz: string): void {
  const clean = String(tz || '').trim();
  if (!clean) {
    configuredSiteTimeZone = '';
    return;
  }
  if (isValidIanaTimeZone(clean)) {
    configuredSiteTimeZone = clean;
  }
}

export function resolveSiteTimeZone(explicitTimeZone?: string): string {
  const explicit = (explicitTimeZone || '').trim();
  if (explicit) {
    if (!isValidIanaTimeZone(explicit)) {
      throw new Error(`无效的 IANA 时区：${explicit}`);
    }
    return explicit;
  }
  if (configuredSiteTimeZone && isValidIanaTimeZone(configuredSiteTimeZone)) {
    return configuredSiteTimeZone;
  }
  const envTz = (process.env.TZ || '').trim();
  if (envTz && isValidIanaTimeZone(envTz)) {
    return envTz;
  }
  const sysTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (sysTz && isValidIanaTimeZone(sysTz)) {
    return sysTz;
  }
  return 'Asia/Shanghai';
}

export function toSiteDateParts(
  isoString: string,
  explicitTimeZone?: string
): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  yearMonth: string;
} {
  const date = new Date(isoString);
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const timeZone = resolveSiteTimeZone(explicitTimeZone);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(validDate);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  return {
    year,
    month,
    day,
    hour,
    minute,
    yearMonth: `${year}-${month}`,
  };
}

/** @deprecated Alias of `toSiteDateParts`, dynamically honors `process.env.TZ` / system timeZone. */
export const toShanghaiDateParts = toSiteDateParts;

export function normalizePostSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `note-${Date.now().toString(36)}`;
}

export function normalizeRelatedSlugs(raw: unknown, maxCount = 4): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = String(item || '')
      .replace(/^\[\[|\]\]$/g, '')
      .trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function serializePostMarkdown(input: {
  id: string;
  slug: string;
  skill: string;
  visibility?: PostVisibility;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  title?: string;
  excerpt?: string;
  location?: string;
  readTimeMinutes?: number;
  quoteSource?: string;
  related?: string[];
  linkCards?: LinkPreviewCard[];
  media?: PostMediaItem[];
  markdown: string;
}): string {
  const frontmatter: Record<string, unknown> = {
    id: input.id,
    slug: input.slug,
    skill: input.skill,
    ...(input.visibility === 'private' ? { visibility: 'private' } : {}),
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
    tags: input.tags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean),
  };
  if (input.title?.trim()) frontmatter.title = input.title.trim();
  if (input.excerpt?.trim()) frontmatter.excerpt = input.excerpt.trim();
  if (input.location?.trim()) frontmatter.location = input.location.trim();
  if (typeof input.readTimeMinutes === 'number' && input.readTimeMinutes > 0) {
    frontmatter.readTimeMinutes = input.readTimeMinutes;
  }
  if (input.quoteSource?.trim()) frontmatter.quoteSource = input.quoteSource.trim();
  const cleanRelated = normalizeRelatedSlugs(input.related, 4);
  if (cleanRelated.length > 0) frontmatter.related = cleanRelated;
  if (Array.isArray(input.linkCards) && input.linkCards.length > 0) {
    frontmatter.linkCards = input.linkCards.filter((c) => c && typeof c.url === 'string' && typeof c.title === 'string');
  }
  if (input.media && input.media.length > 0) {
    frontmatter.media = input.media.map((item) => {
      if (!item || item.type !== 'file') return item;
      const { agentSummary: _omitted, ...rest } = item;
      return rest;
    });
  }

  return matter.stringify(input.markdown.trim() + '\n', frontmatter);
}

export function parsePostFileContent(rawFileContent: string, fileName: string): PostItem {
  const parsed = matter(rawFileContent);
  const data = (parsed.data || {}) as Record<string, unknown>;

  const fallbackSlug = path
    .basename(fileName, '.md')
    .replace(/^\d{4}-\d{2}-\d{2}-/, '');

  const slug =
    typeof data.slug === 'string' && data.slug.trim()
      ? normalizePostSlug(data.slug)
      : normalizePostSlug(fallbackSlug);

  const createdAt =
    typeof data.createdAt === 'string' && !Number.isNaN(new Date(data.createdAt).getTime())
      ? data.createdAt
      : new Date().toISOString();

  const updatedAt =
    typeof data.updatedAt === 'string' && !Number.isNaN(new Date(data.updatedAt).getTime())
      ? data.updatedAt
      : createdAt;

  const { yearMonth } = toShanghaiDateParts(createdAt);

  const tags = Array.isArray(data.tags)
    ? data.tags
        .map((t) => String(t).replace(/^#+/, '').trim())
        .filter(Boolean)
    : [];

  const media: PostMediaItem[] = Array.isArray(data.media)
    ? (data.media as PostMediaItem[]).filter((m) => m && typeof m.src === 'string')
    : typeof data.image === 'string' && data.image.trim()
      ? [{ type: 'image', src: data.image.trim() }]
      : [];

  const markdown = parsed.content.trim();
  const plainText = stripMarkdownToPlain(markdown);
  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined;
  const excerpt =
    typeof data.excerpt === 'string' && data.excerpt.trim() ? data.excerpt.trim() : undefined;
  const location =
    typeof data.location === 'string' && data.location.trim() ? data.location.trim() : undefined;
  const quoteSource =
    typeof data.quoteSource === 'string' && data.quoteSource.trim()
      ? data.quoteSource.trim()
      : undefined;
  const related = normalizeRelatedSlugs(data.related, 4);
  const linkCards: LinkPreviewCard[] = Array.isArray(data.linkCards)
    ? (data.linkCards as LinkPreviewCard[]).filter(
        (c) => Boolean(c && typeof c.url === 'string' && typeof c.title === 'string')
      )
    : [];

  const readTimeMinutes =
    typeof data.readTimeMinutes === 'number' && data.readTimeMinutes > 0
      ? data.readTimeMinutes
      : estimateReadMinutes(plainText);

  const id =
    typeof data.id === 'string' && data.id.trim()
      ? data.id.trim()
      : `${yearMonth.replace('-', '')}-${slug}`;

  return {
    id,
    slug,
    fileName,
    skill: typeof data.skill === 'string' && data.skill.trim() ? data.skill.trim() : 'moment',
    visibility: normalizeVisibility(data.visibility),
    createdAt,
    updatedAt,
    yearMonth,
    tags,
    title,
    excerpt,
    location,
    readTimeMinutes,
    quoteSource,
    ...(related.length > 0 ? { related } : {}),
    ...(linkCards.length > 0 ? { linkCards } : {}),
    media,
    markdown,
    plainText,
    rawFileContent,
  };
}

export async function loadAllPostsFromDisk(): Promise<PostItem[]> {
  await fs.mkdir(DATA_PATHS.postsDir, { recursive: true });
  const entries = await fs.readdir(DATA_PATHS.postsDir, { withFileTypes: true });
  const posts: PostItem[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const fullPath = path.join(DATA_PATHS.postsDir, entry.name);
    try {
      const raw = await fs.readFile(fullPath, 'utf-8');
      posts.push(parsePostFileContent(raw, entry.name));
    } catch {
      // Skip unreadable file safely
    }
  }

  posts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return posts;
}

export interface CreatePostInput {
  slug?: string;
  skill: string;
  visibility?: PostVisibility;
  markdown: string;
  tags: string[];
  title?: string;
  excerpt?: string;
  location?: string;
  readTimeMinutes?: number;
  quoteSource?: string;
  related?: string[];
  linkCards?: LinkPreviewCard[];
  media?: PostMediaItem[];
  createdAt?: string;
}

function getPostsRepoLockKey(): string {
  return path.join(DATA_PATHS.postsDir, '.posts-repo.lock');
}

async function createPostOnDiskUnlocked(input: CreatePostInput): Promise<PostItem> {
  await fs.mkdir(DATA_PATHS.postsDir, { recursive: true });
  const existing = await loadAllPostsFromDisk();
  const existingSlugs = new Set(existing.map((p) => p.slug));

  const createdAt =
    input.createdAt && !Number.isNaN(new Date(input.createdAt).getTime())
      ? input.createdAt
      : new Date().toISOString();

  const dateParts = toShanghaiDateParts(createdAt);
  const baseSlug = normalizePostSlug(
    input.slug ||
      (input.title
        ? `${dateParts.month}${dateParts.day}-${crypto.randomBytes(3).toString('hex')}`
        : `${input.skill}-${dateParts.hour}${dateParts.minute}-${crypto.randomBytes(2).toString('hex')}`)
  );

  let finalSlug = baseSlug;
  let suffix = 2;
  while (existingSlugs.has(finalSlug)) {
    finalSlug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const fileName = `${dateParts.year}-${dateParts.month}-${dateParts.day}-${finalSlug}.md`;
  const filePath = path.join(DATA_PATHS.postsDir, fileName);
  const id = `${dateParts.year}${dateParts.month}${dateParts.day}-${crypto.randomBytes(3).toString('hex')}`;

  const plainText = stripMarkdownToPlain(input.markdown);
  const readTimeMinutes =
    input.readTimeMinutes || (input.skill === 'article' ? estimateReadMinutes(plainText) : undefined);

  const serialized = serializePostMarkdown({
    id,
    slug: finalSlug,
    skill: input.skill || 'moment',
    visibility: normalizeVisibility(input.visibility),
    createdAt,
    updatedAt: createdAt,
    tags: input.tags || [],
    title: input.title,
    excerpt: input.excerpt,
    location: input.location,
    readTimeMinutes,
    quoteSource: input.quoteSource,
    related: input.related,
    linkCards: input.linkCards,
    media: input.media,
    markdown: input.markdown,
  });

  await atomicWriteFile(filePath, serialized);
  return parsePostFileContent(serialized, fileName);
}

export async function createPostOnDisk(input: CreatePostInput): Promise<PostItem> {
  return fileMutex.runExclusive(getPostsRepoLockKey(), () => createPostOnDiskUnlocked(input));
}

export async function createOrSaveRawMarkdownPost(
  rawMarkdownFile: string,
  options?: { allowUpdate?: boolean }
): Promise<PostItem> {
  return fileMutex.runExclusive(getPostsRepoLockKey(), async () => {
    const parsed = matter(rawMarkdownFile);
    const data = (parsed.data || {}) as Record<string, unknown>;

    if (options?.allowUpdate && typeof data.slug === 'string' && data.slug.trim()) {
      const existing = await loadAllPostsFromDisk();
      const matched = existing.find((p) => p.slug === normalizePostSlug(String(data.slug)));
      if (matched) {
        return updatePostOnDiskUnlocked(matched.slug, {
          skill: typeof data.skill === 'string' ? data.skill : matched.skill,
          visibility:
            data.visibility !== undefined ? normalizeVisibility(data.visibility) : matched.visibility,
          title: typeof data.title === 'string' ? data.title : undefined,
          excerpt: typeof data.excerpt === 'string' ? data.excerpt : undefined,
          location: typeof data.location === 'string' ? data.location : undefined,
          quoteSource: typeof data.quoteSource === 'string' ? data.quoteSource : undefined,
          tags: Array.isArray(data.tags) ? data.tags.map(String) : matched.tags,
          related: data.related !== undefined ? normalizeRelatedSlugs(data.related, 4) : matched.related,
          media: Array.isArray(data.media) ? (data.media as PostMediaItem[]) : matched.media,
          markdown: parsed.content.trim(),
        });
      }
    }

    return createPostOnDiskUnlocked({
      slug: typeof data.slug === 'string' ? data.slug : undefined,
      skill: typeof data.skill === 'string' ? data.skill : 'moment',
      visibility: normalizeVisibility(data.visibility),
      title: typeof data.title === 'string' ? data.title : undefined,
      excerpt: typeof data.excerpt === 'string' ? data.excerpt : undefined,
      location: typeof data.location === 'string' ? data.location : undefined,
      quoteSource: typeof data.quoteSource === 'string' ? data.quoteSource : undefined,
      tags: Array.isArray(data.tags) ? data.tags.map(String) : ['日常'],
      related: normalizeRelatedSlugs(data.related, 4),
      media: Array.isArray(data.media)
        ? (data.media as PostMediaItem[])
        : typeof data.image === 'string'
          ? [{ type: 'image', src: data.image }]
          : undefined,
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
      markdown: parsed.content.trim(),
    });
  });
}

export interface UpdatePostInput {
  skill?: string;
  visibility?: PostVisibility;
  markdown?: string;
  tags?: string[];
  title?: string;
  excerpt?: string;
  location?: string;
  readTimeMinutes?: number;
  quoteSource?: string;
  related?: string[];
  linkCards?: LinkPreviewCard[];
  media?: PostMediaItem[];
  rawFileContent?: string;
}

async function updatePostOnDiskUnlocked(slug: string, patch: UpdatePostInput): Promise<PostItem> {
  const existing = await loadAllPostsFromDisk();
  const target = existing.find((p) => p.slug === slug);
  if (!target) {
    throw new Error(`未找到 slug 为 "${slug}" 的内容`);
  }

  const filePath = path.join(DATA_PATHS.postsDir, target.fileName);

  if (patch.rawFileContent) {
    const beforeUrls = extractPostMediaUrls(target);
    const reparsed = parsePostFileContent(patch.rawFileContent, target.fileName);
    const fixed = serializePostMarkdown({
      id: target.id,
      slug: target.slug,
      skill: reparsed.skill,
      visibility: reparsed.visibility,
      createdAt: target.createdAt,
      updatedAt: new Date().toISOString(),
      tags: reparsed.tags,
      title: reparsed.title,
      excerpt: reparsed.excerpt,
      location: reparsed.location,
      readTimeMinutes: reparsed.readTimeMinutes,
      quoteSource: reparsed.quoteSource,
      related: reparsed.related,
      linkCards: reparsed.linkCards,
      media: reparsed.media,
      markdown: reparsed.markdown,
    });
    await atomicWriteFile(filePath, fixed);
    const saved = parsePostFileContent(fixed, target.fileName);
    const afterSet = new Set(extractPostMediaUrls(saved));
    const removed = beforeUrls.filter((u) => !afterSet.has(u));
    if (removed.length > 0) await cleanupUnreferencedMedia(removed);
    return saved;
  }

  const beforeUrls = extractPostMediaUrls(target);
  const nextMarkdown = patch.markdown !== undefined ? patch.markdown : target.markdown;
  const nextSkill = patch.skill !== undefined ? patch.skill : target.skill;
  const plainText = stripMarkdownToPlain(nextMarkdown);

  const serialized = serializePostMarkdown({
    id: target.id,
    slug: target.slug,
    skill: nextSkill,
    visibility:
      patch.visibility !== undefined ? normalizeVisibility(patch.visibility) : target.visibility,
    createdAt: target.createdAt,
    updatedAt: new Date().toISOString(),
    tags: patch.tags !== undefined ? patch.tags : target.tags,
    title: patch.title !== undefined ? patch.title : target.title,
    excerpt: patch.excerpt !== undefined ? patch.excerpt : target.excerpt,
    location: patch.location !== undefined ? patch.location : target.location,
    readTimeMinutes:
      patch.readTimeMinutes !== undefined
        ? patch.readTimeMinutes
        : nextSkill === 'article'
          ? estimateReadMinutes(plainText)
          : target.readTimeMinutes,
    quoteSource: patch.quoteSource !== undefined ? patch.quoteSource : target.quoteSource,
    related: patch.related !== undefined ? normalizeRelatedSlugs(patch.related, 4) : target.related,
    linkCards: patch.linkCards !== undefined ? patch.linkCards : target.linkCards,
    media: patch.media !== undefined ? patch.media : target.media,
    markdown: nextMarkdown,
  });

  await atomicWriteFile(filePath, serialized);
  const saved = parsePostFileContent(serialized, target.fileName);
  const afterSet = new Set(extractPostMediaUrls(saved));
  const removed = beforeUrls.filter((u) => !afterSet.has(u));
  if (removed.length > 0) await cleanupUnreferencedMedia(removed);
  return saved;
}

export async function updatePostOnDisk(slug: string, patch: UpdatePostInput): Promise<PostItem> {
  return fileMutex.runExclusive(getPostsRepoLockKey(), () => updatePostOnDiskUnlocked(slug, patch));
}

export async function deletePostOnDisk(slug: string): Promise<boolean> {
  const mediaCandidates = await fileMutex.runExclusive(getPostsRepoLockKey(), async () => {
    const existing = await loadAllPostsFromDisk();
    const target = existing.find((p) => p.slug === slug);
    if (!target) return null;

    const candidates = extractPostMediaUrls(target);
    const filePath = path.join(DATA_PATHS.postsDir, target.fileName);
    await fs.unlink(filePath).catch(() => {});

    const interactionPath = path.join(DATA_PATHS.interactionsDir, `${target.slug}.json`);
    await fs.unlink(interactionPath).catch(() => {});
    return candidates;
  });
  if (mediaCandidates === null) return false;
  if (mediaCandidates.length > 0) {
    await cleanupUnreferencedMedia(mediaCandidates);
  }
  return true;
}
