import type { APIRoute } from 'astro';
import { getPublicSiteUrl } from '../lib/env';
import { getAccessControlState } from '../lib/storage/access-mode-repo';
import { indexEngine } from '../lib/storage/index-engine';
import { getSiteConfig, interpolateSiteCopy } from '../lib/storage/site-config-repo';

export const GET: APIRoute = async ({ url }) => {
  const access = await getAccessControlState();
  if (access.mode !== 'open' || !access.allowSearchIndexing) {
    return new Response('Not Found', { status: 404 });
  }

  await indexEngine.ensureReady();
  const [site, publicPosts] = await Promise.all([
    getSiteConfig(),
    indexEngine.getAllPostsHydrated({ includePrivate: false }),
  ]);

  const origin = getPublicSiteUrl(url);
  const desc =
    site.seoDescription ||
    interpolateSiteCopy(site.porch.tagline, { siteName: site.siteName, ownerName: site.ownerName });

  const lines: string[] = [
    `# ${site.siteName}`,
    '',
    `> ${desc}`,
    '',
    `- Author: ${site.ownerName}`,
    `- Timeline: ${origin}/timeline`,
    `- Sitemap: ${origin}/sitemap.xml`,
    '',
    '## Public Posts',
    '',
  ];

  for (const { post } of publicPosts) {
    const title = (post.title || post.plainText.replace(/\s+/g, ' ').trim().slice(0, 28) || post.slug).replace(/\n/g, ' ');
    const summary = (post.excerpt || post.plainText.replace(/\s+/g, ' ').trim().slice(0, 120)).replace(/\n/g, ' ');
    const tags = post.tags.length > 0 ? ` (${post.tags.map((t) => `#${t}`).join(' ')})` : '';
    const date = (post.createdAt || '').slice(0, 10);
    lines.push(`- [${title}](${origin}/post/${post.slug}) — ${date}${tags}: ${summary}`);
  }

  return new Response(lines.join('\n') + '\n', {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
