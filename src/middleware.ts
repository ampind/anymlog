import path from 'node:path';
import { defineMiddleware } from 'astro:middleware';
import {
  checkAntiScrapePageRate,
  createOpenPassChallenge,
  detectBlockedCrawlerUa,
  isAllowedSeoGeoCrawler,
  renderOpenModeSilentGateHtml,
} from './lib/auth/anti-crawler';
import { getClientIp } from './lib/auth/rate-limit';
import { sanitizeInternalRedirect } from './lib/auth/porch-guard';
import {
  clearGuestCookie,
  resolveVerifiedAdmin,
  resolveVerifiedVisitor,
} from './lib/auth/session';
import { getStudioPath } from './lib/env';
import { handleMcpWellKnownRequest } from './lib/mcp/oauth';
import { getAccessControlState } from './lib/storage/access-mode-repo';
import {
  banGuestIpAutomated,
  isAdminInitialized,
  isGuestIpBanned,
} from './lib/storage/config-repo';
import { indexEngine } from './lib/storage/index-engine';
import { ensureBackupSchedulerStarted } from './lib/backup/engine';
import { getSiteConfig } from './lib/storage/site-config-repo';
import { resolveActiveTheme } from './lib/storage/themes-repo';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isSameOriginWriteRequest(request: Request, url: URL): boolean {
  if (!STATE_CHANGING_METHODS.has(request.method.toUpperCase())) {
    return true;
  }
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const originHeader = (request.headers.get('origin') || '').trim();
  if (!originHeader) {
    return true;
  }
  if (originHeader.toLowerCase() === 'null') {
    return false;
  }

  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const allowedHosts = new Set<string>();
    if (url.host) allowedHosts.add(url.host.toLowerCase());
    const reqHost = (request.headers.get('host') || '').split(',')[0]?.trim().toLowerCase();
    if (reqHost) allowedHosts.add(reqHost);
    const fwdHost = (request.headers.get('x-forwarded-host') || '').split(',')[0]?.trim().toLowerCase();
    if (fwdHost) allowedHosts.add(fwdHost);
    const pubUrl = (process.env.PUBLIC_SITE_URL || '').trim();
    if (pubUrl) {
      try {
        allowedHosts.add(new URL(pubUrl).host.toLowerCase());
      } catch (err) {
        void err;
      }
    }
    return allowedHosts.has(originHost);
  } catch {
    return false;
  }
}

function applyPrivacyHeaders(response: Response, indexable = false): Response {
  if (!indexable) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  } else {
    response.headers.delete('X-Robots-Tag');
  }
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('Referrer-Policy', 'same-origin');
  response.headers.set('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=()');
  if (!response.headers.has('Content-Security-Policy')) {
    response.headers.set(
      'Content-Security-Policy',
      "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; frame-src 'self' https://www.youtube-nocookie.com https://player.bilibili.com https://player.vimeo.com"
    );
  }
  return response;
}

export const onRequest = defineMiddleware(async (context, next) => {
  if (context.locals.rewrittenFromCustomStudio) {
    const res = await next();
    return applyPrivacyHeaders(res);
  }

  await indexEngine.ensureReady();
  ensureBackupSchedulerStarted();

  const { pathname, search } = context.url;

  // Allow static assets & SEO/GEO manifest endpoints immediately
  if (
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/llms.txt' ||
    pathname === '/favicon.svg' ||
    pathname === '/manifest.webmanifest' ||
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/themes/')
  ) {
    const res = await next();
    const isManifest = pathname === '/robots.txt' || pathname === '/sitemap.xml' || pathname === '/llms.txt';
    return applyPrivacyHeaders(res, isManifest);
  }

  // 0. First-boot Setup Wizard gate (/setup & /api/setup)
  // Existing sites with data/config/admin.json (or valid INITIAL_ADMIN_PASSWORD) bypass /setup seamlessly.
  const initialized = await isAdminInitialized();
  if (!initialized) {
    if (pathname === '/setup' || pathname === '/api/setup') {
      if (pathname === '/api/setup' && !isSameOriginWriteRequest(context.request, context.url)) {
        return applyPrivacyHeaders(
          Response.json({ ok: false, error: '跨站写请求已被同源安全策略拦截' }, { status: 403 })
        );
      }
      const res = await next();
      return applyPrivacyHeaders(res);
    }
    if (pathname.startsWith('/api/')) {
      return applyPrivacyHeaders(
        Response.json({ ok: false, error: '站点尚未完成初始化，请先访问 /setup 完成配置' }, { status: 503 })
      );
    }
    return applyPrivacyHeaders(context.redirect('/setup', 302));
  }
  if (pathname === '/setup') {
    return applyPrivacyHeaders(context.redirect('/', 302));
  }
  if (pathname === '/api/setup') {
    return applyPrivacyHeaders(
      Response.json({ ok: false, error: '站点已完成初始化，该接口已永久关闭' }, { status: 403 })
    );
  }

  const clientIp = getClientIp(context.request, context.clientAddress);
  const [accessState, siteConfig] = await Promise.all([
    getAccessControlState(),
    getSiteConfig(),
  ]);
  const studioPath = siteConfig.studioPath || getStudioPath();

  // Support custom studioPath rewriting onto internal /studio routes seamlessly
  if (studioPath !== '/studio' && (pathname === '/studio' || pathname.startsWith('/studio/'))) {
    return applyPrivacyHeaders(new Response('Not Found', { status: 404 }));
  }

  const isCustomStudioPage =
    studioPath !== '/studio' && (pathname === studioPath || pathname.startsWith(`${studioPath}/`));

  const [visitor, isAdmin] = await Promise.all([
    resolveVerifiedVisitor(context.cookies, accessState, clientIp),
    resolveVerifiedAdmin(context.cookies),
  ]);
  const rawPreview = isAdmin ? (context.url.searchParams.get('previewTheme') || '').trim() : '';
  const activeTheme = await resolveActiveTheme(siteConfig, rawPreview || null);

  const allowPublicIndexing = accessState.mode === 'open' && Boolean(accessState.allowSearchIndexing);
  const isIndexablePublicRoute =
    allowPublicIndexing &&
    (pathname === '/' || pathname === '/timeline' || pathname.startsWith('/post/'));

  context.locals.accessMode = accessState.mode;
  context.locals.allowSearchIndexing = allowPublicIndexing;
  context.locals.openDirectToTimeline = accessState.mode === 'open' && Boolean(accessState.openDirectToTimeline);
  context.locals.isAdmin = isAdmin;
  context.locals.studioPath = studioPath;
  context.locals.siteConfig = siteConfig;
  context.locals.activeTheme = activeTheme;
  context.locals.previewThemeId = rawPreview && activeTheme.id === rawPreview ? rawPreview : null;
  context.locals.guestName = isAdmin ? siteConfig.ownerName : visitor.viewerId;
  context.locals.displayGuestName = isAdmin ? null : visitor.displayName;
  context.locals.canComment =
    isAdmin || (visitor.authenticated && accessState.mode === 'whitelist');
  context.locals.showLogout =
    isAdmin || (visitor.authenticated && accessState.mode !== 'open');

  // 1. Remote MCP Endpoint, Path-Token URL & MCP OAuth 2.1 Discovery/Auth handle their own independent auth
  if (pathname.startsWith('/.well-known/')) {
    const wellKnownRes = handleMcpWellKnownRequest(context.request, context.url, siteConfig.siteName);
    if (wellKnownRes) {
      return applyPrivacyHeaders(wellKnownRes);
    }
  }
  if (pathname === '/api/mcp' || pathname.startsWith('/api/mcp/')) {
    const res = await next();
    return applyPrivacyHeaders(res);
  }

  // 1b. Headless REST API (/api/v1/*) handles its own independent Bearer Token auth
  if (pathname.startsWith('/api/v1/')) {
    const res = await next();
    return applyPrivacyHeaders(res);
  }

  // 1c. Same-origin CSRF guard for cookie-authenticated write APIs (/api/studio/*, /api/interactions/*, /api/porch/*)
  if (
    (pathname.startsWith('/api/studio/') ||
      pathname.startsWith('/api/interactions/') ||
      pathname.startsWith('/api/porch/')) &&
    !isSameOriginWriteRequest(context.request, context.url)
  ) {
    return applyPrivacyHeaders(
      Response.json({ ok: false, error: '跨站写请求已被同源安全策略拦截' }, { status: 403 })
    );
  }

  // 2. Public Porch Page, Public Legal Pages (/privacy, /terms), Version API & Porch APIs
  if (
    pathname === '/' ||
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/api/version' ||
    pathname.startsWith('/api/porch/')
  ) {
    const res = await next();
    return applyPrivacyHeaders(res, (pathname === '/' || pathname === '/privacy' || pathname === '/terms') && isIndexablePublicRoute);
  }

  // 3. Studio Login Page & Login/Logout Auth APIs
  const studioLoginPath = `${studioPath}/login`;
  if (
    pathname === studioLoginPath ||
    pathname === '/api/studio/auth/login' ||
    pathname === '/api/studio/auth/logout'
  ) {
    if (isCustomStudioPage) {
      context.locals.rewrittenFromCustomStudio = true;
      const rewritten = pathname.replace(studioPath, '/studio') + search;
      const res = await context.rewrite(rewritten);
      return applyPrivacyHeaders(res);
    }
    const res = await next();
    return applyPrivacyHeaders(res);
  }

  // 4. Studio Admin Workspace & Studio Admin APIs (Strict Admin Session Required)
  if (
    pathname === studioPath ||
    pathname.startsWith(`${studioPath}/`) ||
    pathname.startsWith('/api/studio/')
  ) {
    if (!isAdmin) {
      if (pathname.startsWith('/api/')) {
        return applyPrivacyHeaders(
          Response.json({ ok: false, error: '未登录管理后台或会话已过期' }, { status: 401 })
        );
      }
      return applyPrivacyHeaders(context.redirect(studioLoginPath, 302));
    }

    if (isCustomStudioPage) {
      context.locals.rewrittenFromCustomStudio = true;
      const rewritten = pathname.replace(studioPath, '/studio') + search;
      const res = await context.rewrite(rewritten);
      return applyPrivacyHeaders(res);
    }

    const res = await next();
    return applyPrivacyHeaders(res);
  }

  // 5. Protected Inner Sanctuary Routes & Protected Media Streaming (/timeline, /post/*, /search, /media/*, /api/*)
  const requestUa = context.request.headers.get('user-agent');
  const isPermittedSeoCrawler = allowPublicIndexing && isAllowedSeoGeoCrawler(requestUa);

  if (!isAdmin) {
    // 5a. Global IP ban & known AI/headless scraper User-Agent rejection
    const crawlerHit = isPermittedSeoCrawler ? null : detectBlockedCrawlerUa(requestUa);
    const ipBanned = await isGuestIpBanned(clientIp);
    if (ipBanned || crawlerHit) {
      clearGuestCookie(context.cookies);
      if (pathname.startsWith('/api/') || pathname.startsWith('/media/')) {
        return applyPrivacyHeaders(
          Response.json({ ok: false, error: '当前访问受限，请稍后再试' }, { status: 403 })
        );
      }
      return applyPrivacyHeaders(
        new Response('当前网络或客户端访问受限，暂不开放抓取。', {
          status: 403,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      );
    }

    // 5b. Per-IP bulk page-scraping rate guard on detail/search routes
    if (pathname.startsWith('/post/') || pathname === '/search') {
      const rate = checkAntiScrapePageRate(clientIp);
      if (!rate.allowed) {
        clearGuestCookie(context.cookies);
        if (rate.shouldAutoBan) {
          await banGuestIpAutomated({ ip: clientIp, triggerReason: '单 IP 高频翻页超限' });
        }
        return applyPrivacyHeaders(
          new Response(`翻阅过快，请歇息 ${rate.retryAfterSec} 秒后再试。`, {
            status: 429,
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Retry-After': String(rate.retryAfterSec),
            },
          })
        );
      }
    }
  }

  if (!visitor.authenticated && !isAdmin) {
    // Allow public porch brand assets (custom sealImage or split-porch cover image) so `/` never 401s
    const isPublicBrandMedia =
      pathname.startsWith('/media/') &&
      (pathname === siteConfig.sealImage || pathname === activeTheme.porchArt?.imageUrl);
    if (isPublicBrandMedia) {
      const res = await next();
      return applyPrivacyHeaders(res, allowPublicIndexing);
    }

    // When Open Mode + SEO/GEO indexing is enabled, allow legitimate Search/GEO/Social preview bots to public HTML & public post OG media
    const normalizedPathname = path.posix.normalize(pathname);
    if (
      isPermittedSeoCrawler &&
      (pathname === '/timeline' ||
        pathname.startsWith('/post/') ||
        (normalizedPathname.startsWith('/media/') && indexEngine.isPublicPostMedia(normalizedPathname)))
    ) {
      const res = await next();
      return applyPrivacyHeaders(res, isIndexablePublicRoute);
    }

    if (pathname.startsWith('/api/') || pathname.startsWith('/media/')) {
      return applyPrivacyHeaders(
        Response.json({ ok: false, error: '请先通过门廊准入校验后再阅览' }, { status: 401 })
      );
    }

    const safeTargetUrl = sanitizeInternalRedirect(pathname + search, '/timeline');

    // Open Mode: serve silent WebCrypto SHA-256 PoW gate in-place so real browsers view articles directly without exposing HTML to bots
    if (accessState.mode === 'open') {
      const challenge = createOpenPassChallenge(clientIp);
      const html = renderOpenModeSilentGateHtml({
        targetUrl: safeTargetUrl,
        ticket: challenge.ticket,
        nonce: challenge.nonce,
        difficulty: challenge.difficulty,
      });
      return applyPrivacyHeaders(
        new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, max-age=0',
          },
        })
      );
    }

    const target = encodeURIComponent(safeTargetUrl);
    return applyPrivacyHeaders(context.redirect(`/?redirect=${target}`, 302));
  }

  const res = await next();
  return applyPrivacyHeaders(res, isIndexablePublicRoute);
});
