import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  I18N_DICTS,
  SUPPORTED_LOCALES,
  detectLocaleFromAcceptLanguage,
  formatYearMonthLabel,
  getDefaultFooterTagline,
  getDefaultPorchCopy,
  normalizeSiteLocale,
  t,
} from '../src/lib/i18n';
import { composeStudioSystemPrompt } from '../src/lib/agent/draft-guard';

test('i18n dictionaries have 100% key parity and non-empty values across zh-CN, zh-TW, en', () => {
  const baseKeys = Object.keys(I18N_DICTS['zh-CN']).sort();
  assert.ok(baseKeys.length > 50, 'Expected substantial dictionary coverage');

  for (const locale of SUPPORTED_LOCALES) {
    const dict = I18N_DICTS[locale];
    const keys = Object.keys(dict).sort();
    assert.deepEqual(keys, baseKeys, `Key mismatch in locale ${locale}`);
    for (const k of keys) {
      const val = dict[k as keyof typeof dict];
      assert.ok(typeof val === 'string' && val.trim().length > 0, `Empty translation for ${locale}:${k}`);
    }
  }
});

test('normalizeSiteLocale and Accept-Language detection resolve zh-CN, zh-TW, en accurately', () => {
  assert.equal(normalizeSiteLocale('zh-CN'), 'zh-CN');
  assert.equal(normalizeSiteLocale('zh-TW'), 'zh-TW');
  assert.equal(normalizeSiteLocale('zh-HK'), 'zh-TW');
  assert.equal(normalizeSiteLocale('zh-Hant'), 'zh-TW');
  assert.equal(normalizeSiteLocale('en'), 'en');
  assert.equal(normalizeSiteLocale('en-US'), 'en');
  assert.equal(normalizeSiteLocale(''), 'zh-CN');
  assert.equal(normalizeSiteLocale(undefined), 'zh-CN');

  assert.equal(detectLocaleFromAcceptLanguage('zh-TW,zh;q=0.9,en;q=0.8'), 'zh-TW');
  assert.equal(detectLocaleFromAcceptLanguage('zh-HK,en;q=0.9'), 'zh-TW');
  assert.equal(detectLocaleFromAcceptLanguage('zh-CN,zh;q=0.9'), 'zh-CN');
  assert.equal(detectLocaleFromAcceptLanguage('en-US,en;q=0.9'), 'en');
  assert.equal(detectLocaleFromAcceptLanguage('fr-FR,fr;q=0.9'), 'en');
});

test('t() interpolation, localized defaults, and AI prompt locale directive work for all 3 locales', () => {
  assert.equal(t('en', 'studio.pageTitle', { siteName: 'AnyMlog' }), 'AnyMlog · Studio');
  assert.equal(t('zh-TW', 'studio.pageTitle', { siteName: 'AnyMlog' }), 'AnyMlog · 後台');
  assert.equal(t('zh-CN', 'studio.pageTitle', { siteName: 'AnyMlog' }), 'AnyMlog · 后台');

  assert.equal(formatYearMonthLabel('2026-12', 'en'), 'December 2026');
  assert.equal(formatYearMonthLabel('2026-12', 'zh-CN'), '2026 年 12 月');
  assert.equal(formatYearMonthLabel('2026-12', 'zh-TW'), '2026 年 12 月');

  assert.ok(getDefaultPorchCopy('en').enterButton === 'Step Inside');
  assert.ok(getDefaultPorchCopy('zh-TW').enterButton === '推門而入');
  assert.ok(getDefaultFooterTagline('en').includes('Notes'));

  const enPrompt = composeStudioSystemPrompt({
    systemPrompt: 'Base',
    locale: 'en',
    skills: [],
    activeTags: [],
    targetVersion: 'v1',
  });
  assert.ok(enPrompt.includes('English'));

  const twPrompt = composeStudioSystemPrompt({
    systemPrompt: 'Base',
    locale: 'zh-TW',
    skills: [],
    activeTags: [],
    targetVersion: 'v1',
  });
  assert.ok(twPrompt.includes('繁體中文'));
});

test('saveSiteConfig migrates untouched default porch/footer copy on locale switch while preserving custom edits (N=2)', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-i18n-porch-'));
  const prevDataDir = process.env.MR_SONG_DATA_DIR;
  process.env.MR_SONG_DATA_DIR = tmpDir;
  try {
    const { getSiteConfig, saveSiteConfig } = await import('../src/lib/storage/site-config-repo');
    // Seed initial zh-CN config with 1 customized porch field & untouched remaining defaults
    const customTagline = 'My bespoke porch tagline';
    await saveSiteConfig({
      locale: 'zh-CN',
      porch: {
        ...getDefaultPorchCopy('zh-CN'),
        tagline: customTagline,
      },
      footerTagline: getDefaultFooterTagline('zh-CN'),
    });

    // N=1: Switch zh-CN -> en
    const afterEn = await saveSiteConfig({ locale: 'en' });
    assert.equal(afterEn.locale, 'en');
    assert.equal(afterEn.porch.tagline, customTagline, 'Custom tagline must NOT be overwritten');
    assert.equal(afterEn.porch.enterButton, getDefaultPorchCopy('en').enterButton);
    assert.equal(afterEn.porch.verifyPrompt, getDefaultPorchCopy('en').verifyPrompt);
    assert.equal(afterEn.porch.passcodeButton, getDefaultPorchCopy('en').passcodeButton);
    assert.equal(afterEn.footerTagline, getDefaultFooterTagline('en'));

    // N=2: Switch en -> zh-TW (disk roundtrip)
    const afterTw = await saveSiteConfig({ locale: 'zh-TW' });
    const reloaded = await getSiteConfig();
    assert.equal(reloaded.locale, 'zh-TW');
    assert.equal(afterTw.porch.tagline, customTagline, 'Custom tagline must still be preserved on 2nd switch');
    assert.equal(reloaded.porch.enterButton, getDefaultPorchCopy('zh-TW').enterButton);
    assert.equal(reloaded.footerTagline, getDefaultFooterTagline('zh-TW'));
  } finally {
    if (prevDataDir === undefined) delete process.env.MR_SONG_DATA_DIR;
    else process.env.MR_SONG_DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
