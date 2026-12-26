import type { APIRoute } from 'astro';
import { getPublicSiteUrl } from '../lib/env';
import { getAccessControlState } from '../lib/storage/access-mode-repo';
import { indexEngine } from '../lib/storage/index-engine';

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async ({ url }) => {
  const access = await getAccessControlState();
  if (access.mode !== 'open' || !access.allowSearchIndexing) {
    return new Response('Not Found', { status: 404 });
  }

  await indexEngine.ensureReady();
  const origin = getPublicSiteUrl(url);
  const publicPosts = await indexEngine.getAllPostsHydrated({ includePrivate: false });

  const entries: string[] = [
    `  <url><loc>${escapeXml(`${origin}/`)}</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
    `  <url><loc>${escapeXml(`${origin}/timeline`)}</loc><changefreq>daily</changefreq><priority>0.9</priority></url>`,
  ];

  for (const { post } of publicPosts) {
    const parsedDate = new Date(post.updatedAt || post.createdAt);
    const lastmodTag = Number.isNaN(parsedDate.getTime())
      ? ''
      : `<lastmod>${parsedDate.toISOString()}</lastmod>`;
    entries.push(
      `  <url><loc>${escapeXml(`${origin}/post/${post.slug}`)}</loc>${lastmodTag}<changefreq>monthly</changefreq><priority>0.8</priority></url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
