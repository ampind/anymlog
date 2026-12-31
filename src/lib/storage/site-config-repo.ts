import fs from 'node:fs/promises';
import { DATA_PATHS, getStudioPath, setConfiguredSiteUrl } from '../env';
import {
  SUPPORTED_LOCALES,
  getDefaultFooterTagline,
  getDefaultPorchCopy,
  normalizeSiteLocale,
  type SiteLocale,
} from '../i18n';
import type { SiteLegalDocs } from '../legal-templates';
import { normalizeProseStyle, type ProseStyleConfig } from '../markdown-prose';
import { atomicWriteFile, fileMutex } from './atomic';
import { migrateSystemPromptForLocale } from './config-repo';
import { cleanupUnreferencedMedia } from './media-gc';
import { setConfiguredSiteTimeZone } from './posts-repo';
import { migrateBuiltinSkillsForLocale } from './skills-repo';
import type { SiteTimelineLayoutSetting } from './theme-presets';

const RESERVED_STUDIO_PATHS = new Set([
  '/api',
  '/post',
  '/posts',
  '/timeline',
  '/search',
  '/media',
  '/themes',
  '/fonts',
  '/_astro',
  '/login',
  '/logout',
  '/index',
  '/robots.txt',
  '/sitemap.xml',
  '/llms.txt',
  '/favicon.svg',
  '/privacy',
  '/terms',
]);

export function validateStudioPath(raw: unknown): { valid: boolean; normalized: string; error?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, normalized: '/studio', error: '请输入有效的后台路径' };
  }
  const trimmed = raw.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    return { valid: false, normalized: '/studio', error: '后台路径不能为空' };
  }
  if (trimmed.includes('/')) {
    return { valid: false, normalized: '/studio', error: '仅支持单级路径（例如 /studio 或 /my-desk），不支持多级斜杠' };
  }
  if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(trimmed)) {
    return {
      valid: false,
      normalized: '/studio',
      error: '路径须为 2–32 位小写字母、数字、连字符(-)或下划线(_)，且以字母或数字开头',
    };
  }
  const normalized = `/${trimmed}`;
  if (RESERVED_STUDIO_PATHS.has(normalized)) {
    return { valid: false, normalized: '/studio', error: `「${normalized}」为系统保留路径，请更换其他名称` };
  }
  return { valid: true, normalized };
}

export interface SitePorchCopy {
  tagline: string;
  enterButton: string;
  verifyPrompt: string;
  verifyPlaceholder: string;
  verifyButton: string;
  knockPrompt: string;
  knockButton: string;
  knockRetryLink: string;
  welcomeBack: string;
  knockReceipt: string;
  passcodePrompt: string;
  passcodePlaceholder: string;
  passcodeButton: string;
}

export interface SiteConfig {
  siteName: string;
  ownerName: string;
  locale: SiteLocale;
  sealText: string;
  sealImage: string | null;
  footerTagline: string;
  seoSubtitle: string;
  seoDescription: string;
  contactEmail?: string;
  siteUrl?: string;
  timeZone?: string;
  studioPath: string;
  activeThemeId: string;
  timelineLayout: SiteTimelineLayoutSetting;
  porch: SitePorchCopy;
  prose?: Partial<ProseStyleConfig> | null;
  legal?: SiteLegalDocs | null;
  updatedAt: string;
}

export const DEFAULT_SITE_PORCH_COPY: SitePorchCopy = {
  tagline: '把散落的日子收进时间线里，慢慢记录生活与思考。',
  enterButton: '推门而入',
  verifyPrompt: '此间存放着{ownerName}的日常碎念，只与现实中的伙伴分享。\n烦请告诉我您是谁，好让我认出您。',
  verifyPlaceholder: '请输入您的名字',
  verifyButton: '确认',
  knockPrompt: '看来是初次到访，不妨轻点「叩门」，容我即刻通报{ownerName}。',
  knockButton: '叩门',
  knockRetryLink: '换个名字重填',
  welcomeBack: '久违了，{name}。门内茶已温好。',
  knockReceipt: '门已叩响，静候{ownerName}应门。',
  passcodePrompt: '此间近期凭暗号共读，请输入本期通行暗号。',
  passcodePlaceholder: '请输入通行暗号',
  passcodeButton: '确认进入',
};

export function createDefaultSiteConfig(locale: SiteLocale = 'zh-CN'): SiteConfig {
  return {
    siteName: 'AnyMlog',
    ownerName: 'AnyMlog',
    locale,
    sealText: 'A',
    sealImage: null,
    footerTagline: getDefaultFooterTagline(locale),
    seoSubtitle: '',
    seoDescription: '',
    contactEmail: '',
    siteUrl: '',
    timeZone: '',
    studioPath: getStudioPath(),
    activeThemeId: 'song-ink',
    timelineLayout: 'theme-default',
    porch: { ...getDefaultPorchCopy(locale) },
    legal: null,
    updatedAt: new Date().toISOString(),
  };
}

function cleanStr(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function normalizeSiteConfig(raw: Partial<SiteConfig> | null | undefined): SiteConfig {
  const locale = normalizeSiteLocale(raw?.locale);
  const def = createDefaultSiteConfig(locale);
  const rawPorch = (raw?.porch || {}) as Partial<SitePorchCopy>;
  const sealImageRaw = typeof raw?.sealImage === 'string' ? raw.sealImage.trim() : '';
  const sealImage =
    sealImageRaw && (sealImageRaw.startsWith('/media/') || /^https?:\/\//i.test(sealImageRaw))
      ? sealImageRaw.slice(0, 500)
      : null;

  return {
    siteName: cleanStr(raw?.siteName, def.siteName, 32),
    ownerName: cleanStr(raw?.ownerName, def.ownerName, 32),
    locale,
    sealText: cleanStr(raw?.sealText, def.sealText, 4),
    sealImage,
    footerTagline: cleanStr(raw?.footerTagline, def.footerTagline, 64),
    seoSubtitle: typeof raw?.seoSubtitle === 'string' ? raw.seoSubtitle.trim().slice(0, 60) : '',
    seoDescription:
      typeof raw?.seoDescription === 'string' ? raw.seoDescription.trim().slice(0, 220) : '',
    contactEmail:
      typeof raw?.contactEmail === 'string' ? raw.contactEmail.trim().slice(0, 120) : '',
    siteUrl:
      typeof raw?.siteUrl === 'string' && /^https?:\/\//i.test(raw.siteUrl.trim())
        ? raw.siteUrl.trim().replace(/\/+$/, '').slice(0, 200)
        : '',
    timeZone:
      typeof raw?.timeZone === 'string' ? raw.timeZone.trim().slice(0, 64) : '',
    studioPath: (() => {
      const check = validateStudioPath(raw?.studioPath);
      return check.valid ? check.normalized : def.studioPath;
    })(),
    activeThemeId: cleanStr(raw?.activeThemeId, def.activeThemeId, 48).replace(/[^a-z0-9_-]/gi, '') || 'song-ink',
    timelineLayout:
      raw?.timelineLayout === 'right-rail' ||
      raw?.timelineLayout === 'three-col' ||
      raw?.timelineLayout === 'top-bar' ||
      raw?.timelineLayout === 'theme-default'
        ? raw.timelineLayout
        : 'theme-default',
    porch: {
      tagline: cleanStr(rawPorch.tagline, def.porch.tagline, 120),
      enterButton: cleanStr(rawPorch.enterButton, def.porch.enterButton, 24),
      verifyPrompt: cleanStr(rawPorch.verifyPrompt, def.porch.verifyPrompt, 240),
      verifyPlaceholder: cleanStr(rawPorch.verifyPlaceholder, def.porch.verifyPlaceholder, 40),
      verifyButton: cleanStr(rawPorch.verifyButton, def.porch.verifyButton, 20),
      knockPrompt: cleanStr(rawPorch.knockPrompt, def.porch.knockPrompt, 200),
      knockButton: cleanStr(rawPorch.knockButton, def.porch.knockButton, 20),
      knockRetryLink: cleanStr(rawPorch.knockRetryLink, def.porch.knockRetryLink, 24),
      welcomeBack: cleanStr(rawPorch.welcomeBack, def.porch.welcomeBack, 120),
      knockReceipt: cleanStr(rawPorch.knockReceipt, def.porch.knockReceipt, 120),
      passcodePrompt: cleanStr(rawPorch.passcodePrompt, def.porch.passcodePrompt, 200),
      passcodePlaceholder: cleanStr(rawPorch.passcodePlaceholder, def.porch.passcodePlaceholder, 40),
      passcodeButton: cleanStr(rawPorch.passcodeButton, def.porch.passcodeButton, 20),
    },
    prose: raw?.prose ? normalizeProseStyle(raw.prose) : null,
    legal: raw?.legal
      ? {
          privacyZh: typeof raw.legal.privacyZh === 'string' ? raw.legal.privacyZh.trim().slice(0, 20000) : '',
          privacyEn: typeof raw.legal.privacyEn === 'string' ? raw.legal.privacyEn.trim().slice(0, 20000) : '',
          termsZh: typeof raw.legal.termsZh === 'string' ? raw.legal.termsZh.trim().slice(0, 20000) : '',
          termsEn: typeof raw.legal.termsEn === 'string' ? raw.legal.termsEn.trim().slice(0, 20000) : '',
        }
      : null,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : def.updatedAt,
  };
}

let siteConfigCache: { filePath: string; mtimeMs: number; size: number; data: SiteConfig } | null = null;

export async function getSiteConfig(): Promise<SiteConfig> {
  const filePath = DATA_PATHS.siteConfigFile;
  try {
    const st = await fs.stat(filePath);
    if (
      siteConfigCache &&
      siteConfigCache.filePath === filePath &&
      siteConfigCache.mtimeMs === st.mtimeMs &&
      siteConfigCache.size === st.size
    ) {
      return siteConfigCache.data;
    }
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = normalizeSiteConfig(JSON.parse(raw) as Partial<SiteConfig>);
    setConfiguredSiteUrl(parsed.siteUrl || '');
    setConfiguredSiteTimeZone(parsed.timeZone || '');
    siteConfigCache = { filePath, mtimeMs: st.mtimeMs, size: st.size, data: parsed };
    return parsed;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code && code !== 'ENOENT') {
      console.warn('Failed to parse site.json, falling back to default:', err);
    }
    return createDefaultSiteConfig();
  }
}

export async function saveSiteConfig(patch: Partial<SiteConfig>): Promise<SiteConfig> {
  const { merged, removedSeal, localeChanged } = await fileMutex.runExclusive(DATA_PATHS.siteConfigFile, async () => {
    const current = await getSiteConfig();
    const nextLocale = patch.locale !== undefined ? normalizeSiteLocale(patch.locale) : current.locale;
    const localeChanged = nextLocale !== current.locale;

    let migratedFooterTagline = patch.footerTagline;
    let migratedPorch: Partial<SitePorchCopy> = { ...(patch.porch || {}) };

    if (localeChanged) {
      // Automatically migrate untouched built-in default copy to the new locale,
      // while strictly preserving any fields the user has customized.
      const defaultFooters = new Set(SUPPORTED_LOCALES.map((loc) => getDefaultFooterTagline(loc).trim()));
      if (migratedFooterTagline === undefined && defaultFooters.has((current.footerTagline || '').trim())) {
        migratedFooterTagline = getDefaultFooterTagline(nextLocale);
      }

      const targetPorchDefaults = getDefaultPorchCopy(nextLocale);
      const allPorchDefaults = SUPPORTED_LOCALES.map((loc) => getDefaultPorchCopy(loc));
      const porchKeys = Object.keys(targetPorchDefaults) as Array<keyof SitePorchCopy>;
      for (const key of porchKeys) {
        if (migratedPorch[key] !== undefined) continue;
        const currentVal = (current.porch[key] || '').trim();
        const isBuiltinDefault = allPorchDefaults.some((def) => def[key].trim() === currentVal);
        if (isBuiltinDefault) {
          migratedPorch[key] = targetPorchDefaults[key];
        }
      }
    }

    const nextProse =
      patch.prose === null
        ? null
        : patch.prose !== undefined
          ? normalizeProseStyle({ ...(current.prose || {}), ...patch.prose })
          : current.prose ?? null;
    const nextLegal =
      patch.legal === null
        ? null
        : patch.legal !== undefined
          ? { ...(current.legal || {}), ...patch.legal }
          : current.legal ?? null;
    const next: SiteConfig = normalizeSiteConfig({
      ...current,
      ...patch,
      ...(migratedFooterTagline !== undefined ? { footerTagline: migratedFooterTagline } : {}),
      porch: {
        ...current.porch,
        ...migratedPorch,
      },
      prose: nextProse,
      legal: nextLegal,
      updatedAt: new Date().toISOString(),
    });
    await atomicWriteFile(DATA_PATHS.siteConfigFile, JSON.stringify(next, null, 2));
    setConfiguredSiteUrl(next.siteUrl || '');
    setConfiguredSiteTimeZone(next.timeZone || '');
    const oldSeal = current.sealImage && current.sealImage !== next.sealImage ? current.sealImage : null;
    return { merged: next, removedSeal: oldSeal, localeChanged };
  });
  if (localeChanged) {
    await migrateSystemPromptForLocale(merged.locale).catch(() => {});
    const migratedSkills = await migrateBuiltinSkillsForLocale(merged.locale).catch(() => []);
    if (migratedSkills.length > 0) {
      const { indexEngine } = await import('./index-engine');
      await indexEngine.rebuildAll().catch(() => {});
    }
  }
  if (removedSeal) await cleanupUnreferencedMedia([removedSeal]);
  return merged;
}

/**
 * Safely interpolates `{siteName}`, `{ownerName}`, `{name}` placeholders in user-configured copy.
 */
export function interpolateSiteCopy(
  template: string,
  vars: { siteName: string; ownerName: string; name?: string }
): string {
  return String(template || '')
    .replace(/\{siteName\}/g, vars.siteName)
    .replace(/\{ownerName\}/g, vars.ownerName)
    .replace(/\{name\}/g, vars.name || '');
}
