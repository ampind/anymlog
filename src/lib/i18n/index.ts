import { DICT_EN } from './dict-en';
import { DICT_ZH_CN, type I18nDict, type I18nKey } from './dict-zh-CN';
import { DICT_ZH_TW } from './dict-zh-TW';
import {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  detectLocaleFromAcceptLanguage,
  normalizeSiteLocale,
  type SiteLocale,
} from './types';

export {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  detectLocaleFromAcceptLanguage,
  normalizeSiteLocale,
  type I18nDict,
  type I18nKey,
  type SiteLocale,
};

export const I18N_DICTS: Record<SiteLocale, I18nDict> = {
  'zh-CN': DICT_ZH_CN,
  'zh-TW': DICT_ZH_TW,
  en: DICT_EN,
};

export function getDict(locale: SiteLocale): I18nDict {
  return I18N_DICTS[locale] || DICT_ZH_CN;
}

const CLIENT_I18N_KEYS: readonly I18nKey[] = [
  'common.save',
  'common.cancel',
  'common.confirm',
  'common.delete',
  'common.edit',
  'common.close',
  'common.back',
  'common.loading',
  'common.saved',
  'common.saving',
  'common.failed',
  'common.retry',
  'common.copy',
  'common.copied',
  'login.errEmpty',
  'login.errFailed',
  'login.errNetwork',
  'porch.errEmptyName',
  'porch.errEmptyPasscode',
  'porch.verifying',
  'porch.knocking',
  'porch.errNetwork',
  'studio.localeSavedReload',
];

export function getClientDict(locale: SiteLocale): Record<string, string> {
  const full = getDict(locale);
  const out: Record<string, string> = {};
  for (const k of CLIENT_I18N_KEYS) {
    out[k] = full[k];
  }
  return out;
}

export function t(
  locale: SiteLocale,
  key: I18nKey,
  vars?: Record<string, string | number | undefined>
): string {
  const dict = getDict(locale);
  let text = dict[key] ?? DICT_ZH_CN[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), v === undefined ? '' : String(v));
    }
  }
  return text;
}

export function L(locale: SiteLocale, zhCn: string, zhTw: string, en: string): string {
  if (locale === 'en') return en;
  if (locale === 'zh-TW') return zhTw;
  return zhCn;
}

export function formatYearMonthLabel(yearMonth: string, locale: SiteLocale): string {
  const m = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!m) return yearMonth;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (locale === 'en') {
    const dt = new Date(Date.UTC(year, month - 1, 1));
    return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(dt);
  }
  return `${year} 年 ${month} 月`;
}

export function getDefaultFooterTagline(locale: SiteLocale): string {
  if (locale === 'en') return 'Notes, thoughts, and quiet days';
  if (locale === 'zh-TW') return '記錄日常與思考';
  return '记录日常与思考';
}

export function getDefaultPorchCopy(locale: SiteLocale) {
  if (locale === 'en') {
    return {
      tagline: 'Gather scattered days onto a quiet timeline, recording life and thoughts at your own pace.',
      enterButton: 'Step Inside',
      verifyPrompt: 'This space holds {ownerName}\'s personal notes, shared only with real-life friends.\nPlease let me know who you are.',
      verifyPlaceholder: 'Enter your name',
      verifyButton: 'Continue',
      knockPrompt: 'Looks like your first visit — tap "Knock" and I\'ll let {ownerName} know right away.',
      knockButton: 'Knock',
      knockRetryLink: 'Try another name',
      welcomeBack: 'Welcome back, {name}. The tea is warm inside.',
      knockReceipt: 'Your knock has been delivered. Waiting for {ownerName} to open the door.',
      passcodePrompt: 'This sanctuary is currently open by shared passcode. Please enter it below.',
      passcodePlaceholder: 'Enter passcode',
      passcodeButton: 'Enter',
    };
  }
  if (locale === 'zh-TW') {
    return {
      tagline: '把散落的日子收進時間線裡，慢慢記錄生活與思考。',
      enterButton: '推門而入',
      verifyPrompt: '此間存放著{ownerName}的日常碎念，只與現實中的夥伴分享。\n煩請告訴我您是誰，好讓我認出您。',
      verifyPlaceholder: '請輸入您的名字',
      verifyButton: '確認',
      knockPrompt: '看來是初次到訪，不妨輕點「叩門」，容我即刻通報{ownerName}。',
      knockButton: '叩門',
      knockRetryLink: '換個名字重填',
      welcomeBack: '久違了，{name}。門內茶已溫好。',
      knockReceipt: '門已叩響，靜候{ownerName}應門。',
      passcodePrompt: '此間近期憑暗號共讀，請輸入本期通行暗號。',
      passcodePlaceholder: '請輸入通行暗號',
      passcodeButton: '確認進入',
    };
  }
  return {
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
}
