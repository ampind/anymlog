import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_PATHS } from '../env';
import { atomicWriteFile, fileMutex } from './atomic';
import type { SiteConfig } from './site-config-repo';
import { parseThemeZipBuffer, sanitizePorchSvg } from './theme-pack-zip';
import {
  BUILT_IN_THEMES,
  SONG_INK_TOKENS,
  VELVET_DUSK_TOKENS,
  type PorchArtSlot,
  type PorchLayoutId,
  type PorchMotionEntrance,
  type PorchMotionExit,
  type SiteTimelineLayoutSetting,
  type ThemeColorScheme,
  type ThemeColorTokens,
  type ThemeDefinition,
  type ThemePorchArt,
  type ThemePorchMotion,
  type ThemeProsePalette,
  type ThemeRadiusPreset,
  type ThemeStageDarkTokens,
  type TimelineLayoutId,
} from './theme-presets';

export {
  BUILT_IN_THEMES,
  type PorchArtSlot,
  type PorchLayoutId,
  type PorchMotionEntrance,
  type PorchMotionExit,
  type SiteTimelineLayoutSetting,
  type ThemeColorScheme,
  type ThemeColorTokens,
  type ThemeDefinition,
  type ThemePorchArt,
  type ThemePorchMotion,
  type ThemeProsePalette,
  type ThemeRadiusPreset,
  type ThemeStageDarkTokens,
  type TimelineLayoutId,
};

export const MAX_CUSTOM_CSS_LEN = 40_000;

/**
 * Strips dangerous CSS constructs (@import exfiltration, </style> breakout, legacy JS expressions).
 */
export function sanitizeCustomCss(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .slice(0, MAX_CUSTOM_CSS_LEN)
    .replace(/<\/style/gi, '/* blocked */')
    .replace(/@import\b[^;]*;?/gi, '/* blocked */')
    .replace(/expression\s*\(/gi, '/* blocked */(')
    .replace(/javascript\s*:/gi, '/* blocked */:')
    .replace(/behavior\s*:/gi, '/* blocked */:')
    .replace(/-moz-binding\s*:/gi, '/* blocked */:')
    .replace(/url\s*\(([^)]+)\)/gi, (full, rawInner: string) => {
      const inner = rawInner.trim().replace(/^['"]|['"]$/g, '').trim();
      if (/^\/(?:media|themes|fonts)\//i.test(inner) || /^data:image\/[a-z0-9.+-]+;base64,/i.test(inner)) {
        return full;
      }
      return '/* blocked-url */';
    })
    .trim();
}

function isValidRgbTriple(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const m = val.trim().match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/);
  if (!m) return false;
  return Number(m[1]) <= 255 && Number(m[2]) <= 255 && Number(m[3]) <= 255;
}

export function hexToRgbTriple(hex: string): string | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

export function rgbTripleToHex(triple: string): string {
  const parts = triple.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '#163828';
  return (
    '#' +
    parts
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function normalizeThemeId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function cleanColorString(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (
    trimmed.toLowerCase() === 'transparent' ||
    /^#[0-9a-f]{3,8}$/i.test(trimmed) ||
    /^rgba?\(\s*[\d.,\s/%]+\)$/i.test(trimmed)
  ) {
    return trimmed;
  }
  return fallback;
}

function normalizeTokens(
  input: Partial<ThemeColorTokens> | undefined,
  fallback: ThemeColorTokens
): ThemeColorTokens {
  const out: Record<string, string> = { ...fallback };
  if (!input) return out as unknown as ThemeColorTokens;

  for (const key of Object.keys(fallback) as Array<keyof ThemeColorTokens>) {
    const val = input[key];
    if (key === 'headerGlassBg') {
      if (typeof val === 'string' && /^rgba?\(\s*[\d.,\s]+\)$/.test(val.trim())) {
        out[key] = val.trim();
      }
      continue;
    }
    if (isValidRgbTriple(val)) {
      out[key] = val.trim();
    } else if (typeof val === 'string') {
      const converted = hexToRgbTriple(val);
      if (converted) out[key] = converted;
    }
  }
  return out as unknown as ThemeColorTokens;
}

function normalizeStageDark(
  input: Partial<ThemeStageDarkTokens> | undefined,
  fallback: ThemeStageDarkTokens
): ThemeStageDarkTokens {
  return {
    bg: cleanColorString(input?.bg, fallback.bg),
    surface: cleanColorString(input?.surface, fallback.surface),
    elevated: cleanColorString(input?.elevated, fallback.elevated),
    border: cleanColorString(input?.border, fallback.border),
    text: cleanColorString(input?.text, fallback.text),
    textMuted: cleanColorString(input?.textMuted, fallback.textMuted),
    accent: cleanColorString(input?.accent, fallback.accent),
  };
}

function normalizeProsePalette(
  input: Partial<ThemeProsePalette> | undefined,
  fallback: ThemeProsePalette
): ThemeProsePalette {
  return {
    markHex: cleanColorString(input?.markHex, fallback.markHex),
    underlineHex: cleanColorString(input?.underlineHex, fallback.underlineHex),
    h2Bg: cleanColorString(input?.h2Bg, fallback.h2Bg),
    h2Num: cleanColorString(input?.h2Num, fallback.h2Num),
    h2Text: cleanColorString(input?.h2Text, fallback.h2Text),
    darkMarkHex: cleanColorString(input?.darkMarkHex, fallback.darkMarkHex),
    darkUnderlineHex: cleanColorString(input?.darkUnderlineHex, fallback.darkUnderlineHex),
    darkAccentHex: cleanColorString(input?.darkAccentHex, fallback.darkAccentHex),
    darkH2Bg: cleanColorString(input?.darkH2Bg, fallback.darkH2Bg),
  };
}

function normalizeCustomTheme(
  raw: Partial<ThemeDefinition>,
  fallbackBase?: ThemeDefinition
): ThemeDefinition {
  const base = fallbackBase || BUILT_IN_THEMES[0];
  const id = normalizeThemeId(raw.id || `custom-${Date.now().toString(36)}`) || `custom-${Date.now().toString(36)}`;
  const validPorchLayouts: PorchLayoutId[] = ['classic-branch', 'minimal-blank', 'centered-card', 'split-editorial'];
  const validTimelineLayouts: TimelineLayoutId[] = ['right-rail', 'three-col', 'top-bar'];
  const validRadii: ThemeRadiusPreset[] = ['sharp', 'soft', 'rounded'];
  const validSlots: PorchArtSlot[] = ['top-right', 'top-left', 'bottom-right', 'fullscreen', 'behind-card'];
  const validEntrances: PorchMotionEntrance[] = ['ink-blur', 'swiss-slide', 'lamp-fade', 'editorial-reveal', 'custom-css'];
  const validExits: PorchMotionExit[] = ['push-through', 'fade', 'curtain', 'custom-css'];

  const rawArtMode = (raw.porchArt as { mode?: string } | undefined)?.mode;
  const artMode: ThemePorchArt['mode'] =
    rawArtMode === 'builtin-branch' || rawArtMode === 'branch-svg'
      ? 'builtin-branch'
      : rawArtMode === 'svg' || rawArtMode === 'image' || rawArtMode === 'none'
        ? rawArtMode
        : base.porchArt.mode;
  const artSlot = validSlots.includes(raw.porchArt?.slot as PorchArtSlot)
    ? (raw.porchArt?.slot as PorchArtSlot)
    : base.porchArt.slot || 'top-right';
  const artUrl =
    typeof raw.porchArt?.imageUrl === 'string' &&
    (raw.porchArt.imageUrl.startsWith('/media/') ||
      raw.porchArt.imageUrl.startsWith('/themes/') ||
      /^https?:\/\//i.test(raw.porchArt.imageUrl))
      ? raw.porchArt.imageUrl.slice(0, 500)
      : undefined;
  const cleanSvg = raw.porchArt?.svg ? sanitizePorchSvg(raw.porchArt.svg) : undefined;

  return {
    schemaVersion: 2,
    id,
    name: (typeof raw.name === 'string' && raw.name.trim().slice(0, 32)) || '自定义主题',
    version: (typeof raw.version === 'string' && raw.version.trim().slice(0, 16)) || '1.0.0',
    description: (typeof raw.description === 'string' && raw.description.trim().slice(0, 120)) || '自定义上传的主题包',
    builtIn: false,
    colorScheme: raw.colorScheme === 'dark' ? 'dark' : raw.colorScheme === 'light' ? 'light' : base.colorScheme,
    defaultTimelineLayout: validTimelineLayouts.includes(raw.defaultTimelineLayout as TimelineLayoutId)
      ? (raw.defaultTimelineLayout as TimelineLayoutId)
      : base.defaultTimelineLayout,
    porchLayout: validPorchLayouts.includes(raw.porchLayout as PorchLayoutId)
      ? (raw.porchLayout as PorchLayoutId)
      : base.porchLayout,
    porchArt: {
      mode: artMode,
      slot: artSlot,
      ...(cleanSvg ? { svg: cleanSvg } : {}),
      ...(artUrl ? { imageUrl: artUrl } : {}),
    },
    porchMotion: {
      entrance: validEntrances.includes(raw.porchMotion?.entrance as PorchMotionEntrance)
        ? (raw.porchMotion?.entrance as PorchMotionEntrance)
        : base.porchMotion.entrance,
      exit: validExits.includes(raw.porchMotion?.exit as PorchMotionExit)
        ? (raw.porchMotion?.exit as PorchMotionExit)
        : base.porchMotion.exit,
    },
    fontDisplay: raw.fontDisplay === 'sans' ? 'sans' : raw.fontDisplay === 'serif' ? 'serif' : base.fontDisplay,
    radius: validRadii.includes(raw.radius as ThemeRadiusPreset)
      ? (raw.radius as ThemeRadiusPreset)
      : base.radius,
    ...(typeof raw.previewUrl === 'string' && raw.previewUrl.startsWith('/themes/')
      ? { previewUrl: raw.previewUrl }
      : {}),
    tokens: normalizeTokens(raw.tokens, base.tokens),
    stageDark: normalizeStageDark(raw.stageDark, base.stageDark),
    prose: normalizeProsePalette(raw.prose, base.prose),
    customCss: sanitizeCustomCss(raw.customCss),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export function isBuiltInThemeId(id: string): boolean {
  return BUILT_IN_THEMES.some((t) => t.id === id);
}

async function loadThemeDirEntry(dirName: string): Promise<ThemeDefinition | null> {
  const id = normalizeThemeId(dirName);
  if (!id || isBuiltInThemeId(id)) return null;
  const themeDir = path.join(DATA_PATHS.themesDir, dirName);
  const manifestPath = path.join(themeDir, 'theme.json');
  try {
    const raw = JSON.parse(await fs.readFile(manifestPath, 'utf-8')) as Partial<ThemeDefinition>;
    let css = typeof raw.customCss === 'string' ? raw.customCss : '';
    try {
      css = await fs.readFile(path.join(themeDir, 'theme.css'), 'utf-8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.warn(`Failed to read theme.css for ${dirName}:`, err);
      }
    }
    let svg = raw.porchArt?.svg || '';
    try {
      svg = await fs.readFile(path.join(themeDir, 'porch-art.svg'), 'utf-8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.warn(`Failed to read porch-art.svg for ${dirName}:`, err);
      }
    }
    let previewUrl = raw.previewUrl;
    const entries = await fs.readdir(themeDir, { withFileTypes: true }).catch(() => []);
    const previewFile = entries.find(
      (e) => e.isFile() && /^preview\.(png|jpg|jpeg|webp|svg)$/i.test(e.name)
    );
    if (previewFile) {
      previewUrl = `/themes/custom/${id}/${previewFile.name}`;
    }
    return normalizeCustomTheme({
      ...raw,
      id,
      previewUrl,
      customCss: css,
      porchArt: {
        ...(raw.porchArt || { mode: svg ? 'svg' : 'none' }),
        ...(svg ? { svg } : {}),
      },
    });
  } catch (err) {
    console.warn(`Skipping invalid theme directory ${dirName}:`, err);
    return null;
  }
}

async function loadCustomThemesFromDisk(): Promise<ThemeDefinition[]> {
  try {
    const entries = await fs.readdir(DATA_PATHS.themesDir, { withFileTypes: true });
    const list: ThemeDefinition[] = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const parsed = await loadThemeDirEntry(entry.name);
        if (parsed && !seen.has(parsed.id)) {
          seen.add(parsed.id);
          list.push(parsed);
        }
      } else if (entry.isFile() && entry.name.endsWith('.json')) {
        const fullPath = path.join(DATA_PATHS.themesDir, entry.name);
        try {
          const raw = JSON.parse(await fs.readFile(fullPath, 'utf-8')) as Partial<ThemeDefinition>;
          const id = normalizeThemeId(raw.id || path.basename(entry.name, '.json'));
          if (!id || isBuiltInThemeId(id) || seen.has(id)) continue;
          seen.add(id);
          list.push(normalizeCustomTheme({ ...raw, id }));
        } catch (err) {
          console.warn(`Skipping invalid custom theme ${entry.name}:`, err);
        }
      }
    }
    return list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code && code !== 'ENOENT') {
      console.warn('Failed to read themes directory:', err);
    }
    return [];
  }
}

export async function listAllThemes(): Promise<ThemeDefinition[]> {
  const custom = await loadCustomThemesFromDisk();
  return [...BUILT_IN_THEMES, ...custom];
}

export async function getThemeById(id: string): Promise<ThemeDefinition | null> {
  const builtIn = BUILT_IN_THEMES.find((t) => t.id === id);
  if (builtIn) return builtIn;
  const custom = await loadCustomThemesFromDisk();
  return custom.find((t) => t.id === id) || null;
}

export async function resolveActiveTheme(
  site: SiteConfig,
  previewThemeId?: string | null
): Promise<ThemeDefinition> {
  if (previewThemeId) {
    const preview = await getThemeById(previewThemeId);
    if (preview) return preview;
  }
  const active = await getThemeById(site.activeThemeId);
  return active || BUILT_IN_THEMES[0];
}

export function resolveTimelineLayout(
  site: SiteConfig,
  theme: ThemeDefinition
): TimelineLayoutId {
  if (
    site.timelineLayout === 'right-rail' ||
    site.timelineLayout === 'three-col' ||
    site.timelineLayout === 'top-bar'
  ) {
    return site.timelineLayout;
  }
  return theme.defaultTimelineLayout || 'right-rail';
}

export async function createCustomTheme(input: {
  baseThemeId?: string;
  theme?: Partial<ThemeDefinition>;
}): Promise<ThemeDefinition> {
  const base = (input.baseThemeId && (await getThemeById(input.baseThemeId))) || BUILT_IN_THEMES[0];
  let id = normalizeThemeId(input.theme?.id || `custom-${Date.now().toString(36).slice(-5)}`);
  if (!id || isBuiltInThemeId(id)) {
    id = `${id || 'theme'}-custom-${Date.now().toString(36).slice(-4)}`;
  }

  const created = normalizeCustomTheme(
    {
      ...input.theme,
      id,
      name: input.theme?.name || `${base.name}（自定义）`,
      updatedAt: new Date().toISOString(),
    },
    base
  );

  const themeDir = path.join(DATA_PATHS.themesDir, created.id);
  await fileMutex.runExclusive(themeDir, async () => {
    await fs.mkdir(themeDir, { recursive: true });
    await atomicWriteFile(path.join(themeDir, 'theme.json'), JSON.stringify(created, null, 2));
    if (created.customCss) {
      await atomicWriteFile(path.join(themeDir, 'theme.css'), created.customCss);
    }
    if (created.porchArt.svg) {
      await atomicWriteFile(path.join(themeDir, 'porch-art.svg'), created.porchArt.svg);
    }
  });
  return created;
}

export async function importThemeFromZipBuffer(buf: Buffer): Promise<ThemeDefinition> {
  const parsed = await parseThemeZipBuffer(buf);
  let id = normalizeThemeId(parsed.manifest.id || parsed.manifest.name || `pack-${Date.now().toString(36).slice(-5)}`);
  if (!id || isBuiltInThemeId(id)) {
    id = `${id || 'pack'}-custom-${Date.now().toString(36).slice(-4)}`;
  }

  // Rewrite relative ./assets/... URLs in theme.css and porchArt.imageUrl to /themes/custom/<id>/assets/...
  const assetPrefix = `/themes/custom/${id}/assets/`;
  const rewrittenCss = parsed.themeCss.replace(
    /url\(\s*(['"]?)(?:\.\/)?assets\/([^'")]+)\1\s*\)/gi,
    (_m, _q, file: string) => `url("${assetPrefix}${file.replace(/[^a-zA-Z0-9._-]/g, '_')}")`
  );
  let rawArtUrl = parsed.manifest.porchArt?.imageUrl;
  if (typeof rawArtUrl === 'string' && /^(?:\.\/)?assets\//i.test(rawArtUrl.trim())) {
    const fname = rawArtUrl.trim().replace(/^(?:\.\/)?assets\//i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
    rawArtUrl = `${assetPrefix}${fname}`;
  }

  const normalized = normalizeCustomTheme({
    ...parsed.manifest,
    id,
    previewUrl: parsed.preview ? `/themes/custom/${id}/${parsed.preview.filename}` : undefined,
    customCss: rewrittenCss,
    porchArt: {
      ...(parsed.manifest.porchArt || { mode: parsed.porchSvg ? 'svg' : 'none' }),
      ...(parsed.porchSvg ? { mode: 'svg', svg: parsed.porchSvg } : {}),
      ...(rawArtUrl ? { imageUrl: rawArtUrl } : {}),
    },
    updatedAt: new Date().toISOString(),
  });

  const themeDir = path.join(DATA_PATHS.themesDir, normalized.id);
  await fileMutex.runExclusive(themeDir, async () => {
    await fs.rm(themeDir, { recursive: true, force: true });
    await fs.mkdir(themeDir, { recursive: true });
    const manifestToDisk = { ...normalized };
    delete manifestToDisk.customCss;
    if (manifestToDisk.porchArt.svg) {
      await atomicWriteFile(path.join(themeDir, 'porch-art.svg'), manifestToDisk.porchArt.svg);
      manifestToDisk.porchArt = { ...manifestToDisk.porchArt, svg: undefined };
    }
    await atomicWriteFile(path.join(themeDir, 'theme.json'), JSON.stringify(manifestToDisk, null, 2));
    if (normalized.customCss) {
      await atomicWriteFile(path.join(themeDir, 'theme.css'), normalized.customCss);
    }
    if (parsed.preview) {
      await fs.writeFile(path.join(themeDir, parsed.preview.filename), parsed.preview.data);
    }
    if (parsed.assets.length > 0) {
      const assetsDir = path.join(themeDir, 'assets');
      await fs.mkdir(assetsDir, { recursive: true });
      for (const asset of parsed.assets) {
        await fs.writeFile(path.join(assetsDir, asset.filename), asset.data);
      }
    }
  });
  return normalized;
}

export async function deleteCustomTheme(id: string): Promise<boolean> {
  if (isBuiltInThemeId(id)) {
    throw new Error('内置主题不可删除');
  }
  const cleanId = normalizeThemeId(id);
  if (!cleanId) return false;
  let removed = false;
  const themeDir = path.join(DATA_PATHS.themesDir, cleanId);
  try {
    await fs.stat(themeDir);
    await fs.rm(themeDir, { recursive: true, force: true });
    removed = true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }
  const jsonPath = path.join(DATA_PATHS.themesDir, `${cleanId}.json`);
  try {
    await fs.unlink(jsonPath);
    removed = true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }
  return removed;
}

const RADIUS_VARS: Record<ThemeRadiusPreset, { sm: string; base: string; md: string; lg: string }> = {
  sharp: { sm: '2px', base: '2px', md: '4px', lg: '6px' },
  soft: { sm: '2px', base: '4px', md: '6px', lg: '8px' },
  rounded: { sm: '4px', base: '6px', md: '10px', lg: '14px' },
};

const SERIF_STACK = '"Noto Serif SC", "Songti SC", "STSong", serif';
const SANS_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", ui-sans-serif, system-ui, sans-serif';

export function getThemeProsePalette(theme: ThemeDefinition): ThemeProsePalette {
  return theme.prose || BUILT_IN_THEMES[0].prose;
}

/**
 * Generates inline CSS custom properties for the active theme.
 * Studio stays strictly visually isolated: neutral layout/typography, inheriting only colorScheme + primary/accent.
 */
export function buildThemeStyleCss(
  theme: ThemeDefinition,
  opts?: { isStudio?: boolean }
): string {
  const isStudio = Boolean(opts?.isStudio);
  const prosePalette = getThemeProsePalette(theme);
  const stage = theme.stageDark || BUILT_IN_THEMES[0].stageDark;
  const resolvedMarkRgb = hexToRgbTriple(prosePalette.markHex) || '246 229 141';
  const resolvedDarkMarkRgb = hexToRgbTriple(prosePalette.darkMarkHex) || '169 207 185';

  const baseTokens: ThemeColorTokens = isStudio
    ? {
        ...(theme.colorScheme === 'dark' ? VELVET_DUSK_TOKENS : SONG_INK_TOKENS),
        accent: theme.tokens.accent,
        primary: theme.tokens.primary,
        onPrimary: theme.tokens.onPrimary,
        primaryContainer: theme.tokens.primaryContainer,
        onPrimaryContainer: theme.tokens.onPrimaryContainer,
      }
    : theme.tokens;

  const r = isStudio ? RADIUS_VARS.soft : RADIUS_VARS[theme.radius] || RADIUS_VARS.soft;
  const displayFont = isStudio
    ? SERIF_STACK
    : theme.fontDisplay === 'sans'
      ? SANS_STACK
      : SERIF_STACK;

  const lines = [
    ':root {',
    `  color-scheme: ${theme.colorScheme};`,
    `  --theme-accent: ${baseTokens.accent};`,
    `  --theme-primary: ${baseTokens.primary};`,
    `  --theme-on-primary: ${baseTokens.onPrimary};`,
    `  --theme-primary-container: ${baseTokens.primaryContainer};`,
    `  --theme-on-primary-container: ${baseTokens.onPrimaryContainer};`,
    `  --theme-secondary: ${baseTokens.secondary};`,
    `  --theme-on-secondary: ${baseTokens.onSecondary};`,
    `  --theme-secondary-container: ${baseTokens.secondaryContainer};`,
    `  --theme-on-secondary-container: ${baseTokens.onSecondaryContainer};`,
    `  --theme-error: ${baseTokens.error};`,
    `  --theme-on-error: ${baseTokens.onError};`,
    `  --theme-error-container: ${baseTokens.errorContainer};`,
    `  --theme-on-error-container: ${baseTokens.onErrorContainer};`,
    `  --theme-surface: ${baseTokens.surface};`,
    `  --theme-surface-dim: ${baseTokens.surfaceDim};`,
    `  --theme-surface-container-lowest: ${baseTokens.surfaceContainerLowest};`,
    `  --theme-surface-container-low: ${baseTokens.surfaceContainerLow};`,
    `  --theme-surface-container: ${baseTokens.surfaceContainer};`,
    `  --theme-surface-container-high: ${baseTokens.surfaceContainerHigh};`,
    `  --theme-surface-container-highest: ${baseTokens.surfaceContainerHighest};`,
    `  --theme-on-surface: ${baseTokens.onSurface};`,
    `  --theme-surface-variant: ${baseTokens.surfaceVariant};`,
    `  --theme-on-surface-variant: ${baseTokens.onSurfaceVariant};`,
    `  --theme-outline: ${baseTokens.outline};`,
    `  --theme-outline-variant: ${baseTokens.outlineVariant};`,
    `  --theme-inverse-surface: ${baseTokens.inverseSurface};`,
    `  --theme-inverse-on-surface: ${baseTokens.inverseOnSurface};`,
    `  --theme-inverse-primary: ${baseTokens.inversePrimary};`,
    `  --theme-header-glass-bg: ${baseTokens.headerGlassBg};`,
    `  --theme-font-display: ${displayFont};`,
    `  --theme-radius-sm: ${r.sm};`,
    `  --theme-radius: ${r.base};`,
    `  --theme-radius-md: ${r.md};`,
    `  --theme-radius-lg: ${r.lg};`,
    `  --stage-bg: ${stage.bg};`,
    `  --stage-surface: ${stage.surface};`,
    `  --stage-elevated: ${stage.elevated};`,
    `  --stage-border: ${stage.border};`,
    `  --stage-text: ${stage.text};`,
    `  --stage-text-muted: ${stage.textMuted};`,
    `  --stage-accent: ${stage.accent};`,
    `  --prose-mark-rgb: ${resolvedMarkRgb};`,
    `  --prose-underline-color: ${prosePalette.underlineHex};`,
    `  --prose-h2-bg: ${prosePalette.h2Bg};`,
    `  --prose-h2-border: ${prosePalette.h2Bg === 'transparent' ? 'transparent' : 'color-mix(in srgb, currentColor 12%, transparent)'};`,
    `  --prose-h2-pad-x: ${prosePalette.h2Bg === 'transparent' ? '0px' : '16px'};`,
    `  --prose-h2-num: ${prosePalette.h2Num};`,
    `  --prose-h2-text: ${prosePalette.h2Text};`,
    `  --prose-list-accent: rgb(var(--theme-primary));`,
    `  --prose-dark-mark-rgb: ${resolvedDarkMarkRgb};`,
    `  --prose-dark-underline-color: ${prosePalette.darkUnderlineHex};`,
    `  --prose-dark-accent: ${prosePalette.darkAccentHex};`,
    `  --prose-dark-h2-bg: ${prosePalette.darkH2Bg};`,
    `  --prose-dark-h2-border: ${prosePalette.darkH2Bg === 'transparent' ? 'transparent' : 'rgb(169 207 185 / 0.2)'};`,
    '}',
  ];

  if (!isStudio && theme.customCss) {
    lines.push(sanitizeCustomCss(theme.customCss));
  }

  return lines.join('\n');
}
