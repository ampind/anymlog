import type { APIRoute } from 'astro';
import {
  buildHeadlessCurlExamples,
  buildUniversalAgentSkillMarkdown,
} from '../../../lib/api/skill-template';
import { getPublicSiteUrl } from '../../../lib/env';
import {
  createHeadlessApiToken,
  getHeadlessApiConfigForAdmin,
  revokeHeadlessApiToken,
  setHeadlessApiEnabled,
} from '../../../lib/storage/headless-api-repo';
import { getSiteConfig } from '../../../lib/storage/site-config-repo';

export const GET: APIRoute = async ({ url }) => {
  const [view, siteConfig] = await Promise.all([getHeadlessApiConfigForAdmin(), getSiteConfig()]);
  const siteUrl = getPublicSiteUrl(url);
  const firstToken = view.tokens[0]?.tokenValue || 'msapi_你的独立令牌';
  return Response.json({
    ok: true,
    ...view,
    baseEndpoint: `${siteUrl}/api/v1`,
    skillMarkdown: buildUniversalAgentSkillMarkdown({
      siteName: siteConfig.siteName,
      siteUrl,
    }),
    curlExamples: buildHeadlessCurlExamples({
      siteUrl,
      tokenPlaceholder: firstToken,
    }),
  });
};

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const body = (await request.json()) as {
      action?: 'toggle' | 'createToken' | 'revokeToken';
      enabled?: boolean;
      clientName?: string;
      tokenId?: string;
    };

    if (body.action === 'toggle') {
      const enabled = await setHeadlessApiEnabled(Boolean(body.enabled));
      return Response.json({ ok: true, enabled });
    }

    if (body.action === 'createToken') {
      const created = await createHeadlessApiToken(body.clientName || 'Orca');
      const [view, siteConfig] = await Promise.all([
        getHeadlessApiConfigForAdmin(),
        getSiteConfig(),
      ]);
      const siteUrl = getPublicSiteUrl(url);
      return Response.json({
        ok: true,
        created,
        ...view,
        skillMarkdown: buildUniversalAgentSkillMarkdown({
          siteName: siteConfig.siteName,
          siteUrl,
        }),
        curlExamples: buildHeadlessCurlExamples({
          siteUrl,
          tokenPlaceholder: created.token,
        }),
      });
    }

    if (body.action === 'revokeToken') {
      if (!body.tokenId) {
        return Response.json({ ok: false, error: '缺少 tokenId' }, { status: 400 });
      }
      await revokeHeadlessApiToken(body.tokenId);
      const view = await getHeadlessApiConfigForAdmin();
      return Response.json({ ok: true, ...view });
    }

    return Response.json({ ok: false, error: '未知操作' }, { status: 400 });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || 'Headless API 配置更新失败' },
      { status: 400 }
    );
  }
};
