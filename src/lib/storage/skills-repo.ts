import fs from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import type { SiteLocale } from '../i18n';
import { DATA_PATHS } from '../env';
import { atomicWriteFile, fileMutex } from './atomic';
import {
  BUILTIN_SKILL_SLUGS,
  getDefaultSkillTemplate,
  getDefaultSkillTemplates,
  isBuiltinDefaultSkillContent,
} from './default-skills';
import type {
  SkillContainerStyle,
  SkillDefinition,
  SkillDisplayConfig,
  SkillFoldStyle,
  SkillFontStyle,
  SkillMediaStyle,
} from './types';

export const DEFAULT_DISPLAY_CONFIG: SkillDisplayConfig = {
  container: 'stream',
  font: 'sans',
  media: 'photo-grid',
  fold: 'fold-5-4',
};

const VALID_CONTAINERS = new Set<SkillContainerStyle>(['stream', 'framed', 'quote']);
const VALID_FONTS = new Set<SkillFontStyle>(['sans', 'serif']);
const VALID_MEDIA = new Set<SkillMediaStyle>([
  'text-only',
  'photo-grid',
  'photo-grid-4-3',
  'audio-wave',
  'video-16-9',
  'cover-top',
]);
const VALID_FOLDS = new Set<SkillFoldStyle>(['always-open', 'fold-5-4', 'fold-excerpt']);

export function sanitizeSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'custom-skill';
}

export function parseSkillMarkdown(rawContent: string, fallbackSlug = 'moment'): SkillDefinition {
  const parsed = matter(rawContent);
  const data = (parsed.data || {}) as Record<string, unknown>;
  const rawDisplay = ((data.display as Record<string, unknown>) || {}) as Record<string, unknown>;

  const slug = sanitizeSlug(typeof data.slug === 'string' && data.slug ? data.slug : fallbackSlug);
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : slug;
  const description =
    typeof data.description === 'string' && data.description.trim()
      ? data.description.trim()
      : '博客内容创作规约';

  const container = VALID_CONTAINERS.has(rawDisplay.container as SkillContainerStyle)
    ? (rawDisplay.container as SkillContainerStyle)
    : DEFAULT_DISPLAY_CONFIG.container;
  const font = VALID_FONTS.has(rawDisplay.font as SkillFontStyle)
    ? (rawDisplay.font as SkillFontStyle)
    : DEFAULT_DISPLAY_CONFIG.font;
  const media = VALID_MEDIA.has(rawDisplay.media as SkillMediaStyle)
    ? (rawDisplay.media as SkillMediaStyle)
    : DEFAULT_DISPLAY_CONFIG.media;
  const fold = VALID_FOLDS.has(rawDisplay.fold as SkillFoldStyle)
    ? (rawDisplay.fold as SkillFoldStyle)
    : DEFAULT_DISPLAY_CONFIG.fold;
  const badge = typeof rawDisplay.badge === 'string' ? rawDisplay.badge.trim() : undefined;

  const subtitle =
    typeof data.subtitle === 'string' && data.subtitle.trim()
      ? data.subtitle.trim()
      : deriveSubtitle({ container, font, media, fold, badge });

  return {
    name,
    slug,
    subtitle,
    description,
    display: { container, font, media, fold, ...(badge ? { badge } : {}) },
    instructions: parsed.content.trim(),
    rawContent,
  };
}

function deriveSubtitle(display: SkillDisplayConfig): string {
  if (display.container === 'framed') return '浅底细框装裱';
  if (display.container === 'quote') return '左竖线引语笺';
  if (display.media === 'photo-grid-4-3') return '4:3 画册网格';
  if (display.media === 'audio-wave') return '水墨声波笺';
  if (display.media === 'video-16-9') return '16:9 静默画幅';
  return '无框流式';
}

export async function loadAllSkillsFromDisk(): Promise<SkillDefinition[]> {
  await fs.mkdir(DATA_PATHS.skillsDir, { recursive: true });
  const entries = await fs.readdir(DATA_PATHS.skillsDir, { withFileTypes: true });
  const skills: SkillDefinition[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const slugFromFile = path.basename(entry.name, '.md');
    const fullPath = path.join(DATA_PATHS.skillsDir, entry.name);
    try {
      const raw = await fs.readFile(fullPath, 'utf-8');
      skills.push(parseSkillMarkdown(raw, slugFromFile));
    } catch {
      // Skip malformed unreadable files safely
    }
  }

  const order = ['moment', 'gallery', 'audio', 'video', 'article', 'book-note'];
  skills.sort((a, b) => {
    const ia = order.indexOf(a.slug);
    const ib = order.indexOf(b.slug);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.slug.localeCompare(b.slug);
  });

  return skills;
}

export async function saveSkillMarkdown(
  rawContent: string,
  previousSlug?: string
): Promise<SkillDefinition> {
  const parsed = parseSkillMarkdown(rawContent, previousSlug || 'custom-note');
  const targetPath = path.join(DATA_PATHS.skillsDir, `${parsed.slug}.md`);

  await fileMutex.runExclusive(targetPath, async () => {
    await atomicWriteFile(targetPath, rawContent.endsWith('\n') ? rawContent : `${rawContent}\n`);
    if (previousSlug && previousSlug !== parsed.slug) {
      const oldPath = path.join(DATA_PATHS.skillsDir, `${sanitizeSlug(previousSlug)}.md`);
      if (oldPath !== targetPath) {
        await fs.unlink(oldPath).catch(() => {});
      }
    }
  });

  return parsed;
}

export async function deleteSkillBySlug(slug: string): Promise<boolean> {
  const safe = sanitizeSlug(slug);
  const all = await loadAllSkillsFromDisk();
  if (all.length <= 1) {
    throw new Error('至少需要保留一个内容 Skill');
  }
  const targetPath = path.join(DATA_PATHS.skillsDir, `${safe}.md`);
  try {
    await fs.unlink(targetPath);
    return true;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return false;
    throw err;
  }
}

export function getBuiltInSkillSlugs(): string[] {
  return [...BUILTIN_SKILL_SLUGS];
}

export async function resetSkillToDefault(
  slug: string,
  locale: SiteLocale = 'zh-CN'
): Promise<SkillDefinition> {
  const safe = sanitizeSlug(slug);
  const tpl = getDefaultSkillTemplate(safe, locale);
  if (!tpl) {
    throw new Error(`「${safe}」不是内置默认分类 Skill，无法恢复默认模板`);
  }
  await fs.mkdir(DATA_PATHS.skillsDir, { recursive: true });
  const targetPath = path.join(DATA_PATHS.skillsDir, `${tpl.slug}.md`);
  await fileMutex.runExclusive(targetPath, async () => {
    await atomicWriteFile(targetPath, tpl.content.endsWith('\n') ? tpl.content : `${tpl.content}\n`);
  });
  return parseSkillMarkdown(tpl.content, tpl.slug);
}

export async function resetAllSkillsToFactoryDefault(
  locale: SiteLocale = 'zh-CN'
): Promise<SkillDefinition[]> {
  await fs.mkdir(DATA_PATHS.skillsDir, { recursive: true });
  const templates = getDefaultSkillTemplates(locale);
  await fileMutex.runExclusive(DATA_PATHS.skillsDir, async () => {
    const entries = await fs.readdir(DATA_PATHS.skillsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        try {
          await fs.unlink(path.join(DATA_PATHS.skillsDir, entry.name));
        } catch (err: unknown) {
          if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
        }
      }
    }
    for (const tpl of templates) {
      const targetPath = path.join(DATA_PATHS.skillsDir, `${tpl.slug}.md`);
      await atomicWriteFile(targetPath, tpl.content.endsWith('\n') ? tpl.content : `${tpl.content}\n`);
    }
  });
  return loadAllSkillsFromDisk();
}

export async function migrateBuiltinSkillsForLocale(nextLocale: SiteLocale): Promise<string[]> {
  await fs.mkdir(DATA_PATHS.skillsDir, { recursive: true });
  const migrated: string[] = [];
  const templates = getDefaultSkillTemplates(nextLocale);
  await fileMutex.runExclusive(DATA_PATHS.skillsDir, async () => {
    for (const tpl of templates) {
      const targetPath = path.join(DATA_PATHS.skillsDir, `${tpl.slug}.md`);
      let shouldWrite = false;
      try {
        const current = await fs.readFile(targetPath, 'utf-8');
        if (isBuiltinDefaultSkillContent(tpl.slug, current)) {
          shouldWrite = true;
        }
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
          // Do not recreate deleted skills during locale switch
          shouldWrite = false;
        } else {
          throw err;
        }
      }
      if (shouldWrite) {
        await atomicWriteFile(targetPath, tpl.content.endsWith('\n') ? tpl.content : `${tpl.content}\n`);
        migrated.push(tpl.slug);
      }
    }
  });
  return migrated;
}
