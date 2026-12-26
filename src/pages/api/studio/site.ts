import type { APIRoute } from 'astro';
import { DEFAULT_LEGAL_TEMPLATES } from '../../../lib/legal-templates';
import {
  DEFAULT_SITE_PORCH_COPY,
  getSiteConfig,
  saveSiteConfig,
  type SiteConfig,
} from '../../../lib/storage/site-config-repo';

export const GET: APIRoute = async () => {
  const site = await getSiteConfig();
  return Response.json({
    ok: true,
    site,
    defaultPorchCopy: DEFAULT_SITE_PORCH_COPY,
    defaultLegalTemplates: DEFAULT_LEGAL_TEMPLATES,
  });
};

export const PUT: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as Partial<SiteConfig>;
    const site = await saveSiteConfig(body);
    return Response.json({ ok: true, site });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '保存站点设置失败' },
      { status: 400 }
    );
  }
};
