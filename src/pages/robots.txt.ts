import type { APIRoute } from 'astro';
import { getPublicSiteUrl, getStudioPath } from '../lib/env';
import { getAccessControlState } from '../lib/storage/access-mode-repo';
import { getSiteConfig } from '../lib/storage/site-config-repo';

export const GET: APIRoute = async ({ url }) => {
  const access = await getAccessControlState();
  const allowIndex = access.mode === 'open' && Boolean(access.allowSearchIndexing);

  if (!allowIndex) {
    return new Response('User-agent: *\nDisallow: /\n', {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=120',
      },
    });
  }

  const origin = getPublicSiteUrl(url);
  const site = await getSiteConfig();
  const studioPath = site.studioPath || getStudioPath();
  const body = [
    'User-agent: *',
    'Allow: /',
    'Allow: /timeline',
    'Allow: /post/',
    'Disallow: /api/',
    'Disallow: /search',
    `Disallow: ${studioPath}`,
    'Disallow: /studio',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
