import type { APIRoute } from 'astro';
import { getSiteConfig } from '../lib/storage/site-config-repo';
import { resolveActiveTheme, rgbTripleToHex } from '../lib/storage/themes-repo';

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const GET: APIRoute = async () => {
  const site = await getSiteConfig();
  const theme = await resolveActiveTheme(site);
  const seal = Array.from(site.sealText || '松')[0] || '松';
  const fill = rgbTripleToHex(theme.tokens.accent);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="6" fill="${fill}"/>
  <text x="32" y="30.5" dominant-baseline="central" text-anchor="middle" fill="#FFFFFF" font-family="'Noto Serif SC', 'Songti SC', serif" font-weight="600" font-size="36">${escapeXml(seal)}</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
