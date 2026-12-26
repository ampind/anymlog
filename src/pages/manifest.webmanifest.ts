import type { APIRoute } from 'astro';
import { getSiteConfig } from '../lib/storage/site-config-repo';
import { resolveActiveTheme } from '../lib/storage/themes-repo';

function rgbTripletToHex(triplet: string | undefined, fallback: string): string {
  if (!triplet) return fallback;
  const parts = triplet.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return fallback;
  return (
    '#' +
    parts
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export const GET: APIRoute = async () => {
  const site = await getSiteConfig();
  const theme = await resolveActiveTheme(site, null);
  const bgColor = rgbTripletToHex(theme.tokens.surface, '#FAF9F6');
  const themeColor = rgbTripletToHex(theme.tokens.surface, '#FAF9F6');
  const iconSrc = site.sealImage || '/favicon.svg';
  const iconType = site.sealImage ? 'image/png' : 'image/svg+xml';

  const manifest = {
    name: site.siteName || 'AnyMlog',
    short_name: site.siteName || 'AnyMlog',
    description: site.seoDescription || site.footerTagline || '个人私密时间线与内容空间',
    start_url: '/timeline',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: bgColor,
    theme_color: themeColor,
    icons: [
      {
        src: iconSrc,
        sizes: 'any',
        type: iconType,
        purpose: 'any',
      },
    ],
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
