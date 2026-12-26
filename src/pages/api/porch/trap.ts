import type { APIRoute } from 'astro';
import { isAllowedSeoGeoCrawler } from '../../../lib/auth/anti-crawler';
import { getClientIp } from '../../../lib/auth/rate-limit';
import { clearGuestCookie } from '../../../lib/auth/session';
import { banGuestIpAutomated } from '../../../lib/storage/config-repo';

const SUBRESOURCE_DESTS = new Set(['image', 'script', 'style', 'audio', 'video', 'font', 'embed', 'object']);

/**
 * Layer 3 Anti-Crawler Honeypot Trap Route.
 * Completely hidden from sighted users & assistive screen readers (`aria-hidden`, `tabindex="-1"`, off-screen).
 * Guards against third-party cross-site `<img>` CSRF entrapment so real visitors/admins cannot be framed.
 */
const handleTrap: APIRoute = async ({ request, cookies, locals, clientAddress }) => {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  const secFetchMode = (request.headers.get('sec-fetch-mode') || '').toLowerCase();
  const secFetchDest = (request.headers.get('sec-fetch-dest') || '').toLowerCase();

  // Ignore cross-site subresource embeds (e.g. external `<img src=".../api/porch/trap">`)
  const isCrossSiteSubresource =
    SUBRESOURCE_DESTS.has(secFetchDest) ||
    (secFetchSite === 'cross-site' && secFetchMode !== '' && secFetchMode !== 'navigate');

  const isPermittedIndexer =
    Boolean(locals.allowSearchIndexing) && isAllowedSeoGeoCrawler(request.headers.get('user-agent'));

  if (!locals.isAdmin && !isCrossSiteSubresource && !isPermittedIndexer) {
    const ip = getClientIp(request, clientAddress);
    clearGuestCookie(cookies);
    await banGuestIpAutomated({ ip, triggerReason: '触发隐形蜜罐链接' });
  }
  return new Response('Forbidden', {
    status: 403,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};

export const GET = handleTrap;
export const POST = handleTrap;
