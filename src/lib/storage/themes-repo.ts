import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_PATHS } from '../env';
import { DEFAULT_PROSE_STYLE, normalizeProseStyle, type ProseStyleConfig } from '../markdown-prose';
import { atomicWriteFile, fileMutex } from './atomic';
import { cleanupUnreferencedMedia } from './media-gc';
import type { SiteConfig } from './site-config-repo';
import {
  BUILT_IN_THEMES,
  MIDNIGHT_INK_TOKENS,
  SONG_INK_TOKENS,
  type PorchLayoutId,
  type ThemeColorScheme,
  type ThemeColorTokens,
  type ThemeDefinition,
  type ThemeRadiusPreset,
} from './theme-presets';

export {
  BUILT_IN_THEMES,
  type PorchLayoutId,
  type ThemeColorScheme,
  type ThemeColorTokens,
  type ThemeDefinition,
  type ThemeRadiusPreset,
};

export const MAX_CUSTOM_CSS_LEN = 20_000;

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

function normalizeCustomTheme(raw: Partial<ThemeDefinition>, fallbackBase?: ThemeDefinition): ThemeDefinition {
  const base = fallbackBase || BUILT_IN_THEMES[0];
  const id = normalizeThemeId(raw.id || `custom-${Date.now().toString(36)}`) || `custom-${Date.now().toString(36)}`;
  const validLayouts: PorchLayoutId[] = ['classic-branch', 'minimal-blank', 'centered-card', 'split-editorial'];
  const validRadii: ThemeRadiusPreset[] = ['sharp', 'soft', 'rounded'];

  const artMode =
    raw.porchArt?.mode === 'branch-svg' || raw.porchArt?.mode === 'none' || raw.porchArt?.mode === 'image'
      ? raw.porchArt.mode
      : base.porchArt.mode;
  const artUrl =
    typeof raw.porchArt?.imageUrl === 'string' &&
    (raw.porchArt.imageUrl.startsWith('/media/') || /^https?:\/\//i.test(raw.porchArt.imageUrl))
      ? raw.porchArt.imageUrl.slice(0, 500)
      : undefined;

  return {
    id,
    name: (typeof raw.name === 'string' && raw.name.trim().slice(0, 32)) || '自定义主题',
    description: (typeof raw.description === 'string' && raw.description.trim().slice(0, 120)) || '基于模板定制的个人风格',
    builtIn: false,
    colorScheme: raw.colorScheme === 'dark' ? 'dark' : raw.colorScheme === 'light' ? 'light' : base.colorScheme,
    porchLayout: validLayouts.includes(raw.porchLayout as PorchLayoutId)
      ? (raw.porchLayout as PorchLayoutId)
      : base.porchLayout,
    porchArt: { mode: artMode, ...(artUrl ? { imageUrl: artUrl } : {}) },
    fontDisplay: raw.fontDisplay === 'sans' ? 'sans' : raw.fontDisplay === 'serif' ? 'serif' : base.fontDisplay,
    radius: validRadii.includes(raw.radius as ThemeRadiusPreset)
      ? (raw.radius as ThemeRadiusPreset)
      : base.radius,
    tokens: normalizeTokens(raw.tokens, base.tokens),
    customCss: sanitizeCustomCss(raw.customCss),
    copyPresets: raw.copyPresets && typeof raw.copyPresets === 'object' ? raw.copyPresets : base.copyPresets,
    updatedAt: new Date().toISOString(),
  };
}

function isBuiltInThemeId(id: string): boolean {
  return BUILT_IN_THEMES.some((t) => t.id === id);
}

async function loadCustomThemesFromDisk(): Promise<ThemeDefinition[]> {
  try {
    const entries = await fs.readdir(DATA_PATHS.themesDir, { withFileTypes: true });
    const list: ThemeDefinition[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const fullPath = path.join(DATA_PATHS.themesDir, entry.name);
      try {
        const raw = JSON.parse(await fs.readFile(fullPath, 'utf-8')) as Partial<ThemeDefinition>;
        const id = normalizeThemeId(raw.id || path.basename(entry.name, '.json'));
        if (!id || isBuiltInThemeId(id)) continue;
        list.push(normalizeCustomTheme({ ...raw, id }));
      } catch (err) {
        console.warn(`Skipping invalid custom theme ${entry.name}:`, err);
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

export async function createCustomTheme(input: {
  baseThemeId?: string;
  theme?: Partial<ThemeDefinition>;
}): Promise<ThemeDefinition> {
  const base = (input.baseThemeId && (await getThemeById(input.baseThemeId))) || BUILT_IN_THEMES[0];
  let id = normalizeThemeId(input.theme?.id || `${base.id}-custom-${Date.now().toString(36).slice(-4)}`);
  if (!id || isBuiltInThemeId(id)) {
    id = `custom-${Date.now().toString(36)}`;
  }

  const existing = await getThemeById(id);
  if (existing) {
    id = `${id}-${Date.now().toString(36).slice(-3)}`;
  }

  const created = normalizeCustomTheme(
    {
      ...input.theme,
      id,
      name: input.theme?.name || `${base.name}（副本）`,
    },
    base
  );

  const filePath = path.join(DATA_PATHS.themesDir, `${created.id}.json`);
  await fileMutex.runExclusive(filePath, async () => {
    await atomicWriteFile(filePath, JSON.stringify(created, null, 2));
  });
  return created;
}

export async function updateCustomTheme(
  id: string,
  patch: Partial<ThemeDefinition>
): Promise<ThemeDefinition> {
  if (isBuiltInThemeId(id)) {
    throw new Error('内置主题为只读，请先克隆为自定义主题后再修改');
  }
  const existing = await getThemeById(id);
  if (!existing) {
    throw new Error('未找到该自定义主题');
  }
  const updated = normalizeCustomTheme(
    {
      ...existing,
      ...patch,
      id: existing.id,
      tokens: patch.tokens ? { ...existing.tokens, ...patch.tokens } : existing.tokens,
      porchArt: patch.porchArt ? { ...existing.porchArt, ...patch.porchArt } : existing.porchArt,
    },
    existing
  );
  const filePath = path.join(DATA_PATHS.themesDir, `${updated.id}.json`);
  await fileMutex.runExclusive(filePath, async () => {
    await atomicWriteFile(filePath, JSON.stringify(updated, null, 2));
  });
  const oldImg = existing.porchArt?.imageUrl;
  if (oldImg && oldImg !== updated.porchArt?.imageUrl) {
    await cleanupUnreferencedMedia([oldImg]);
  }
  return updated;
}

export async function deleteCustomTheme(id: string): Promise<boolean> {
  if (isBuiltInThemeId(id)) {
    throw new Error('内置主题不可删除');
  }
  const cleanId = normalizeThemeId(id);
  if (!cleanId) return false;
  const existing = await getThemeById(cleanId);
  const filePath = path.join(DATA_PATHS.themesDir, `${cleanId}.json`);
  try {
    await fs.unlink(filePath);
    if (existing?.porchArt?.imageUrl) {
      await cleanupUnreferencedMedia([existing.porchArt.imageUrl]);
    }
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') return false;
    throw err;
  }
}

const RADIUS_VARS: Record<ThemeRadiusPreset, { sm: string; base: string; md: string; lg: string }> = {
  sharp: { sm: '2px', base: '3px', md: '4px', lg: '6px' },
  soft: { sm: '2px', base: '4px', md: '6px', lg: '8px' },
  rounded: { sm: '4px', base: '6px', md: '10px', lg: '14px' },
};

const SERIF_STACK = '"Noto Serif SC", "Songti SC", "STSong", serif';
const SANS_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", ui-sans-serif, system-ui, sans-serif';

export interface ThemeProsePalette {
  markHex: string;
  underlineHex: string;
  h2Bg: string;
  h2Num: string;
  h2Text: string;
  darkMarkHex: string;
  darkUnderlineHex: string;
  darkAccentHex: string;
  darkH2Bg: string;
}

export function getThemeProsePalette(theme: ThemeDefinition): ThemeProsePalette {
  if (theme.id === 'minimal-white') {
    return {
      markHex: '#FFF066',
      underlineHex: '#E5B800',
      h2Bg: '#111111',
      h2Num: '#FFF066',
      h2Text: '#FFFFFF',
      darkMarkHex: '#A9CFB9',
      darkUnderlineHex: '#DEC488',
      darkAccentHex: '#D4E3D8',
      darkH2Bg: '#1C221F',
    };
  }
  if (theme.id === 'midnight-ink' || theme.colorScheme === 'dark') {
    return {
      markHex: '#3D5A4B',
      underlineHex: '#7FB3D5',
      h2Bg: '#1E293B',
      h2Num: '#93C5FD',
      h2Text: '#F1F5F9',
      darkMarkHex: '#93C5FD',
      darkUnderlineHex: '#E2C275',
      darkAccentHex: '#93C5FD',
      darkH2Bg: '#1E293B',
    };
  }
  if (theme.id === 'warm-editorial') {
    return {
      markHex: '#F4D58D',
      underlineHex: '#B84A39',
      h2Bg: '#2B211B',
      h2Num: '#F4D58D',
      h2Text: '#FAF6F0',
      darkMarkHex: '#E2C285',
      darkUnderlineHex: '#E59C8C',
      darkAccentHex: '#E2C285',
      darkH2Bg: '#221C18',
    };
  }
  // Default: song-ink (素笺松墨: light 03c + dark 03d 温润青金)
  return {
    markHex: '#F6E58D',
    underlineHex: '#D4A843',
    h2Bg: '#1A1C1A',
    h2Num: '#E6EFE9',
    h2Text: '#FAF9F6',
    darkMarkHex: '#A9CFB9',
    darkUnderlineHex: '#DEC488',
    darkAccentHex: '#A9CFB9',
    darkH2Bg: '#1C221F',
  };
}

/**
 * Generates inline CSS custom properties for the active theme.
 * When `isStudio` is true, keeps Studio's crisp neutral layout/typography and only inherits
 * the theme's colorScheme (light/dark) and primary/accent brand colors.
 */
export function buildThemeStyleCss(
  theme: ThemeDefinition,
  opts?: { isStudio?: boolean; prose?: Partial<ProseStyleConfig> | null }
): string {
  const isStudio = Boolean(opts?.isStudio);
  const proseCfg = normalizeProseStyle(opts?.prose, DEFAULT_PROSE_STYLE);
  const prosePalette = getThemeProsePalette(theme);
  const resolvedMarkHex =
    proseCfg.highlightColor === 'theme' ? prosePalette.markHex : proseCfg.highlightColor;
  const resolvedMarkRgb = hexToRgbTriple(resolvedMarkHex) || '246 229 141';
  const resolvedUnderlineHex =
    proseCfg.underlineColor === 'theme' ? prosePalette.underlineHex : proseCfg.underlineColor;
  const resolvedDarkMarkHex =
    proseCfg.highlightColor === 'theme' ? prosePalette.darkMarkHex : proseCfg.highlightColor;
  const resolvedDarkMarkRgb = hexToRgbTriple(resolvedDarkMarkHex) || '169 207 185';
  const resolvedDarkUnderlineHex =
    proseCfg.underlineColor === 'theme' ? prosePalette.darkUnderlineHex : proseCfg.underlineColor;
  const listAccentCss =
    proseCfg.listAccent === 'accent'
      ? 'rgb(var(--theme-accent))'
      : proseCfg.listAccent === 'ink'
        ? 'rgb(var(--theme-on-surface-variant))'
        : 'rgb(var(--theme-primary))';
  const baseTokens: ThemeColorTokens = isStudio
    ? {
        ...(theme.colorScheme === 'dark' ? MIDNIGHT_INK_TOKENS : SONG_INK_TOKENS),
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
    `  --prose-mark-rgb: ${resolvedMarkRgb};`,
    `  --prose-underline-color: ${resolvedUnderlineHex};`,
    `  --prose-h2-bg: ${prosePalette.h2Bg};`,
    `  --prose-h2-num: ${prosePalette.h2Num};`,
    `  --prose-h2-text: ${prosePalette.h2Text};`,
    `  --prose-list-accent: ${listAccentCss};`,
    `  --prose-dark-mark-rgb: ${resolvedDarkMarkRgb};`,
    `  --prose-dark-underline-color: ${resolvedDarkUnderlineHex};`,
    `  --prose-dark-accent: ${prosePalette.darkAccentHex};`,
    `  --prose-dark-h2-bg: ${prosePalette.darkH2Bg};`,
    '}',
  ];

  if (!isStudio && theme.customCss) {
    lines.push(sanitizeCustomCss(theme.customCss));
  }

  return lines.join('\n');
}
