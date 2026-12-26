export type SiteLocale = 'zh-CN' | 'zh-TW' | 'en';

export const SUPPORTED_LOCALES: readonly SiteLocale[] = ['zh-CN', 'zh-TW', 'en'] as const;

export const LOCALE_LABELS: Record<SiteLocale, string> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
};

export function normalizeSiteLocale(raw: unknown): SiteLocale {
  if (typeof raw !== 'string') return 'zh-CN';
  const v = raw.trim().toLowerCase();
  if (!v) return 'zh-CN';
  if (v === 'en' || v.startsWith('en-') || v.startsWith('en_')) return 'en';
  if (
    v === 'zh-tw' ||
    v === 'zh_tw' ||
    v === 'zh-hk' ||
    v === 'zh_hk' ||
    v === 'zh-mo' ||
    v === 'zh_mo' ||
    v.includes('hant')
  ) {
    return 'zh-TW';
  }
  return 'zh-CN';
}

export function detectLocaleFromAcceptLanguage(header: string | null | undefined): SiteLocale {
  if (!header || typeof header !== 'string') return 'zh-CN';
  const parts = header
    .split(',')
    .map((segment) => {
      const [tag, ...params] = segment.trim().split(';');
      const qParam = params.find((p) => p.trim().startsWith('q='));
      const q = qParam ? Number(qParam.trim().slice(2)) : 1;
      return { tag: (tag || '').trim().toLowerCase(), q: Number.isFinite(q) ? q : 1 };
    })
    .filter((item) => item.tag)
    .sort((a, b) => b.q - a.q);

  for (const { tag } of parts) {
    if (tag.startsWith('zh-tw') || tag.startsWith('zh-hk') || tag.startsWith('zh-mo') || tag.includes('hant')) {
      return 'zh-TW';
    }
    if (tag.startsWith('zh')) {
      return 'zh-CN';
    }
    if (tag.startsWith('en')) {
      return 'en';
    }
  }
  return 'en';
}
