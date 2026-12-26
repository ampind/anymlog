import type { APIRoute } from 'astro';
import { setAdminCookie } from '../../lib/auth/session';
import {
  getDefaultFooterTagline,
  getDefaultPorchCopy,
  normalizeSiteLocale,
} from '../../lib/i18n';
import {
  initializeAdminPasswordOnce,
  isAdminInitialized,
  migrateSystemPromptForLocale,
  saveLLMSettings,
} from '../../lib/storage/config-repo';
import { PROVIDER_DEFAULTS } from '../../lib/storage/llm-providers';
import { saveSiteConfig, validateStudioPath } from '../../lib/storage/site-config-repo';
import { migrateBuiltinSkillsForLocale } from '../../lib/storage/skills-repo';
import type { LLMProviderPreset } from '../../lib/storage/types';

export const GET: APIRoute = async ({ url }) => {
  const initialized = await isAdminInitialized();
  return Response.json({
    ok: true,
    initialized,
    detectedOrigin: `${url.protocol}//${url.host}`,
  });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  if (await isAdminInitialized()) {
    return Response.json({ ok: false, error: '站点已完成初始化，该接口已永久关闭' }, { status: 403 });
  }

  let body: {
    locale?: string;
    siteName?: string;
    ownerName?: string;
    siteUrl?: string;
    timeZone?: string;
    contactEmail?: string;
    adminPassword?: string;
    studioPath?: string;
    llm?: {
      provider?: string;
      baseUrl?: string;
      model?: string;
      modelName?: string;
      apiKey?: string;
    } | null;
  } = {};

  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: '请求格式错误' }, { status: 400 });
  }

  const password = String(body.adminPassword || '');
  if (password.length < 8) {
    return Response.json({ ok: false, error: '管理员密码至少需要 8 位字符' }, { status: 400 });
  }

  const rawStudioPath = (body.studioPath || '/studio').trim() || '/studio';
  const pathCheck = validateStudioPath(rawStudioPath);
  if (!pathCheck.valid) {
    return Response.json({ ok: false, error: pathCheck.error || '后台路径格式不合法' }, { status: 400 });
  }

  const siteLocale = normalizeSiteLocale(body.locale);
  const siteName = (body.siteName || 'AnyMlog').trim().slice(0, 32) || 'AnyMlog';
  const ownerName = (body.ownerName || siteName).trim().slice(0, 32) || siteName;
  const sealText = Array.from(siteName)[0] || 'A';

  try {
    const adminRec = await initializeAdminPasswordOnce(password);
    await saveSiteConfig({
      locale: siteLocale,
      siteName,
      ownerName,
      sealText,
      footerTagline: getDefaultFooterTagline(siteLocale),
      porch: getDefaultPorchCopy(siteLocale),
      siteUrl: (body.siteUrl || '').trim(),
      timeZone: (body.timeZone || '').trim(),
      contactEmail: (body.contactEmail || '').trim(),
      studioPath: pathCheck.normalized,
    });
    await migrateSystemPromptForLocale(siteLocale).catch(() => {});
    await migrateBuiltinSkillsForLocale(siteLocale).catch(() => {});

    if (body.llm?.apiKey && body.llm.apiKey.trim()) {
      const rawProvider = (body.llm.provider || 'custom_openai') as LLMProviderPreset;
      const providerKey: LLMProviderPreset =
        rawProvider in PROVIDER_DEFAULTS ? rawProvider : 'custom_openai';
      const preset = PROVIDER_DEFAULTS[providerKey];
      await saveLLMSettings({
        provider: providerKey,
        baseUrl: (body.llm.baseUrl || '').trim() || preset.baseUrl,
        modelName: (body.llm.modelName || body.llm.model || '').trim() || preset.defaultModel,
        apiKey: body.llm.apiKey.trim(),
      });
    }

    setAdminCookie(cookies, request, adminRec.sessionVersion, true);
    return Response.json({
      ok: true,
      studioPath: pathCheck.normalized,
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '初始化失败，请重试' },
      { status: 400 }
    );
  }
};
