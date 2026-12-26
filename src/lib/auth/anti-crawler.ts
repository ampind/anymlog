import crypto from 'node:crypto';
import { sha256Hex, signHmacToken, verifyHmacToken } from '../storage/crypto';
import { normalizeIpAddress } from './ip-geo';
import { hasLeadingZeroBits, sanitizeInternalRedirect } from './porch-guard';
import { rateLimiter } from './rate-limit';

export const OPEN_PASS_POW_DIFFICULTY = 12; // ~4,096 SHA-256 hashes (~15-35ms silently in browser)
const OPEN_TICKET_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes

interface OpenPassTicket extends Record<string, unknown> {
  kind: 'open_pass';
  ipHash: string;
  issuedAt: number;
  nonce: string;
  diff: number;
}

const consumedOpenNonces = new Set<string>();
const MAX_OPEN_NONCES = 4000;

function rememberOpenNonce(nonce: string): void {
  if (consumedOpenNonces.size >= MAX_OPEN_NONCES) {
    const oldest = consumedOpenNonces.values().next().value;
    if (oldest) consumedOpenNonces.delete(oldest);
  }
  consumedOpenNonces.add(nonce);
}

export function hashVisitorIpFingerprint(ip: string): string {
  return sha256Hex(`visitor-ip:${normalizeIpAddress(ip)}`).slice(0, 16);
}

/**
 * Layer 2: Known AI crawlers, LLM bulk scrapers, CLI HTTP harvesters & headless browser signatures.
 */
const BLOCKED_CRAWLER_UA_PATTERNS: RegExp[] = [
  /\bGPTBot\b/i,
  /\bChatGPT-User\b/i,
  /\bOAI-SearchBot\b/i,
  /\bClaudeBot\b/i,
  /\bClaude-Web\b/i,
  /\banthropic-ai\b/i,
  /\bCCBot\b/i,
  /\bPerplexityBot\b/i,
  /\bPerplexity-User\b/i,
  /\bBytespider\b/i,
  /\bGoogle-Extended\b/i,
  /\bAmazonbot\b/i,
  /\bMeta-ExternalAgent\b/i,
  /\bFacebookBot\b/i,
  /\bDiffbot\b/i,
  /\bCohere-ai\b/i,
  /\bYouBot\b/i,
  /\bOmgilibot\b/i,
  /\bScrapy\b/i,
  /\bpython-requests\b/i,
  /\bpython-httpx\b/i,
  /\baiohttp\b/i,
  /\bGo-http-client\b/i,
  /\bHeadlessChrome\b/i,
  /\bPhantomJS\b/i,
  /\bWget\//i,
];

/**
 * Legitimate Search Engine, Social Preview & GEO (AI Answer Engine) crawlers.
 * Only permitted when `accessMode === 'open' && allowSearchIndexing === true`.
 */
const ALLOWED_SEO_GEO_CRAWLER_PATTERNS: RegExp[] = [
  /\bGooglebot\b/i,
  /\bBingbot\b/i,
  /\bBaiduspider\b/i,
  /\bDuckDuckBot\b/i,
  /\bApplebot\b/i,
  /\bYandexBot\b/i,
  /\bSogou\b/i,
  /\bGPTBot\b/i,
  /\bOAI-SearchBot\b/i,
  /\bChatGPT-User\b/i,
  /\bClaudeBot\b/i,
  /\bClaude-SearchBot\b/i,
  /\bPerplexityBot\b/i,
  /\bPerplexity-User\b/i,
  /\bGoogle-Extended\b/i,
  /\bTwitterbot\b/i,
  /\bSlackbot\b/i,
  /\bfacebookexternalhit\b/i,
  /\bMicroMessenger\b/i,
];

export function isAllowedSeoGeoCrawler(userAgent: string | null | undefined): boolean {
  const ua = (userAgent || '').trim();
  if (!ua) return false;
  return ALLOWED_SEO_GEO_CRAWLER_PATTERNS.some((p) => p.test(ua));
}

export function detectBlockedCrawlerUa(userAgent: string | null | undefined): string | null {
  const ua = (userAgent || '').trim();
  if (!ua) return null;
  for (const pattern of BLOCKED_CRAWLER_UA_PATTERNS) {
    if (pattern.test(ua)) {
      return pattern.source;
    }
  }
  return null;
}

/**
 * Layer 4: Per-IP page traversal rate guard on `/post/*` & `/search` to stop bulk scraping.
 * - Soft limit: > 28 detail/search page loads per minute -> 429 cooldown & revoke open cookie
 * - Hard limit: > 65 detail/search page loads per minute -> auto-ban IP
 */
export function checkAntiScrapePageRate(ip: string): {
  allowed: boolean;
  retryAfterSec: number;
  shouldAutoBan: boolean;
} {
  const cleanIp = normalizeIpAddress(ip);
  const hard = rateLimiter.check(`scrape-hard:${cleanIp}`, 65, 60_000);
  if (!hard.allowed) {
    return {
      allowed: false,
      retryAfterSec: hard.retryAfterSec,
      shouldAutoBan: true,
    };
  }
  const soft = rateLimiter.check(`scrape-soft:${cleanIp}`, 28, 60_000);
  if (!soft.allowed) {
    return {
      allowed: false,
      retryAfterSec: soft.retryAfterSec,
      shouldAutoBan: false,
    };
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    shouldAutoBan: false,
  };
}

/**
 * Layer 1: Silent WebCrypto / Pure-JS SHA-256 Proof-of-Work challenge for Open Mode direct entry.
 */
export function createOpenPassChallenge(
  clientIp: string,
  difficulty = OPEN_PASS_POW_DIFFICULTY
): { ticket: string; nonce: string; difficulty: number } {
  const nonce = crypto.randomBytes(10).toString('hex');
  const payload: OpenPassTicket = {
    kind: 'open_pass',
    ipHash: hashVisitorIpFingerprint(clientIp),
    issuedAt: Date.now(),
    nonce,
    diff: difficulty,
  };
  return {
    ticket: signHmacToken(payload, 'guest'),
    nonce,
    difficulty,
  };
}

export function verifyOpenPassChallenge(params: {
  ticket?: string;
  powSolution?: string;
  webdriver?: boolean;
  honeypot?: string;
  clientIp: string;
}): { passed: boolean; reason?: string; shouldAutoBan?: boolean } {
  if (params.honeypot && params.honeypot.trim().length > 0) {
    return { passed: false, reason: 'honeypot_triggered', shouldAutoBan: true };
  }
  if (params.webdriver === true) {
    return { passed: false, reason: 'headless_webdriver', shouldAutoBan: true };
  }
  const { ticket, powSolution, clientIp } = params;
  if (!ticket || !powSolution || typeof powSolution !== 'string' || powSolution.length > 64) {
    return { passed: false, reason: 'missing_ticket_or_pow' };
  }

  const parsed = verifyHmacToken<OpenPassTicket>(ticket, 'guest');
  if (!parsed || parsed.kind !== 'open_pass') {
    return { passed: false, reason: 'invalid_ticket' };
  }

  if (typeof parsed.issuedAt !== 'number' || Date.now() - parsed.issuedAt > OPEN_TICKET_MAX_AGE_MS) {
    return { passed: false, reason: 'expired_ticket' };
  }

  if (parsed.ipHash !== hashVisitorIpFingerprint(clientIp)) {
    return { passed: false, reason: 'ip_mismatch' };
  }

  if (!parsed.nonce || consumedOpenNonces.has(parsed.nonce)) {
    return { passed: false, reason: 'replayed_nonce' };
  }

  const diff = typeof parsed.diff === 'number' ? parsed.diff : OPEN_PASS_POW_DIFFICULTY;
  if (!hasLeadingZeroBits(`${parsed.nonce}:${powSolution}`, diff)) {
    return { passed: false, reason: 'invalid_pow' };
  }

  rememberOpenNonce(parsed.nonce);
  return { passed: true };
}

function escapeHtmlAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Renders a minimal rice-paper (#FAF9F6) silent PoW gate page when an unauthenticated
 * human clicks a direct deep-link (e.g. `/post/xxx` or `/timeline`) in Open Mode.
 * Completes in ~20-40ms in real browsers and reloads the exact URL without exposing article HTML to scrapers.
 */
export function renderOpenModeSilentGateHtml(params: {
  targetUrl: string;
  ticket: string;
  nonce: string;
  difficulty: number;
}): string {
  const safeTarget = escapeHtmlAttr(sanitizeInternalRedirect(params.targetUrl, '/timeline'));
  const safeTicket = escapeHtmlAttr(params.ticket);
  const safeNonce = escapeHtmlAttr(params.nonce);
  const safeDiff = Number(params.difficulty || OPEN_PASS_POW_DIFFICULTY);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
  <title>AnyMlog — 加载中</title>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      background: #FAF9F6;
      color: #414844;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .hint {
      font-size: 13px;
      letter-spacing: 0.08em;
      opacity: 0;
      animation: fadeIn 320ms ease 420ms forwards;
    }
    @keyframes fadeIn { to { opacity: 0.72; } }
  </style>
</head>
<body>
  <div id="gate" class="hint" data-target="${safeTarget}" data-ticket="${safeTicket}" data-nonce="${safeNonce}" data-diff="${safeDiff}">正在展卷…</div>
  <noscript><p style="font-size:13px;color:#414844;">请启用浏览器 JavaScript 后刷新访问。</p></noscript>
  <script>
    (function () {
      var el = document.getElementById('gate');
      if (!el) return;
      var target = el.getAttribute('data-target') || '/timeline';
      if (target.charAt(0) !== '/' || target.charAt(1) === '/' || target.indexOf('\\\\') !== -1) {
        target = '/timeline';
      }
      var ticket = el.getAttribute('data-ticket') || '';
      var nonce = el.getAttribute('data-nonce') || '';
      var diff = Number(el.getAttribute('data-diff') || '12');

      var K = new Uint32Array([
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
      ]);
      var W = new Uint32Array(64);
      function sha0(s) {
        var len = s.length;
        W.fill(0);
        for (var i = 0; i < len; i++) W[i >> 2] |= (s.charCodeAt(i) & 255) << (24 - (i & 3) * 8);
        W[len >> 2] |= 0x80 << (24 - (len & 3) * 8);
        W[15] = len * 8;
        for (var j = 16; j < 64; j++) {
          var w15 = W[j - 15], w2 = W[j - 2];
          var s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
          var s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
          W[j] = (W[j - 16] + s0 + W[j - 7] + s1) >>> 0;
        }
        var a = 0x6a09e667, b = 0xbb67ae85, c = 0x3c6ef372, d = 0xa54ff53a;
        var e = 0x510e527f, f = 0x9b05688c, g = 0x1f83d9ab, h = 0x5be0cd19;
        for (var r = 0; r < 64; r++) {
          var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
          var ch = (e & f) ^ (~e & g);
          var t1 = (h + S1 + ch + K[r] + W[r]) >>> 0;
          var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
          var maj = (a & b) ^ (a & c) ^ (b & c);
          var t2 = (S0 + maj) >>> 0;
          h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        return (0x6a09e667 + a) >>> 0;
      }

      var counter = 0;
      var prefix = nonce + ':';
      function solve() {
        var limit = counter + 2048;
        while (counter < limit) {
          var cand = counter.toString(36);
          if (Math.clz32(sha0(prefix + cand)) >= diff) {
            fetch('/api/porch/open-pass', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ticket: ticket,
                pow: cand,
                webdriver: navigator.webdriver === true
              })
            }).then(function (res) {
              if (res.ok) {
                window.location.replace(target);
              } else {
                el.style.opacity = '1';
                el.textContent = '当前访问受限，请稍后再试。';
              }
            }).catch(function () {
              el.style.opacity = '1';
              el.textContent = '网络微恙，请刷新重试。';
            });
            return;
          }
          counter++;
        }
        setTimeout(solve, 0);
      }
      solve();
    })();
  </script>
</body>
</html>`;
}
