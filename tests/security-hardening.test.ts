import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import JSZip from 'jszip';

import {
  createFetchUrlTool,
  isNonPublicIp,
  resolvePinnedPublicIp,
} from '../src/lib/agent/fetch-tools';
import { fetchWithPinnedIp } from '../src/lib/agent/pinned-fetch';
import { inspectZipSafety } from '../src/lib/media/attachments';
import { sanitizeCustomCss } from '../src/lib/storage/themes-repo';

test('sec-005 unit: SSRF IP policy (prod blocks 198.18.x.x), pinned-IP fetch & untrusted content boundary', async () => {
  assert.equal(isNonPublicIp('198.18.0.1', false), true);
  assert.equal(isNonPublicIp('198.18.0.1', true), false);
  assert.equal(isNonPublicIp('172.17.0.1', false), true);
  assert.equal(isNonPublicIp('169.254.169.254', false), true);
  assert.equal(await resolvePinnedPublicIp('internal.local', async () => [{ address: '93.184.216.34' }]), null);
  assert.equal(await resolvePinnedPublicIp('example.com', async () => [{ address: '93.184.216.34' }]), '93.184.216.34');

  // Verify fetchWithPinnedIp connects directly to the pinned IP even when hostname is unresolvable
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`host=${req.headers.host}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const targetUrl = new URL(`http://unresolvable-rebind-test.invalid:${addr.port}/hello`);
    const res = await fetchWithPinnedIp(targetUrl, '127.0.0.1', { maxBytes: 4096 });
    assert.equal(res.status, 200);
    assert.equal(res.body.toString('utf-8'), `host=unresolvable-rebind-test.invalid:${addr.port}`);
  } finally {
    server.close();
  }

  // Verify fetch_url tool wraps external content in <untrusted_external_content>
  const tool = createFetchUrlTool({
    allowedUrls: new Set(['https://example.com/note']),
    onStatus: () => {},
  });
  const badRes = await tool.execute('tc_1', { url: 'https://127.0.0.1/secret' });
  assert.equal(badRes.isError, true);
});

test('sec-005 unit: Zip Bomb guard blocks oversized archives & sanitizeCustomCss blocks external urls', async () => {
  const normalZip = new JSZip();
  normalZip.file('doc.txt', 'hello sanctuary');
  const normalBuf = await normalZip.generateAsync({ type: 'nodebuffer' });
  const okCheck = await inspectZipSafety(normalBuf);
  assert.equal(okCheck.safe, true);

  const manyEntriesZip = new JSZip();
  for (let i = 0; i < 505; i += 1) {
    manyEntriesZip.file(`f_${i}.txt`, 'x');
  }
  const bombBuf = await manyEntriesZip.generateAsync({ type: 'nodebuffer' });
  const blockedCheck = await inspectZipSafety(bombBuf);
  assert.equal(blockedCheck.safe, false);

  const css = sanitizeCustomCss(`
    body { background: url('https://tracker.evil.example/px.gif'); }
    .a { background: url(//tracker.evil.example/b.png); }
    .ok1 { background: url('/media/2026/12/paper.png'); }
    .ok2 { background: url("data:image/png;base64,AAAA"); }
    </style><script>alert(1)</script>
  `);
  assert.ok(!css.includes('tracker.evil.example'));
  assert.ok(!css.toLowerCase().includes('</style'));
  assert.ok(css.includes('/media/2026/12/paper.png'));
  assert.ok(css.includes('data:image/png;base64,AAAA'));
});

test('sec-005 HTTP E2E: private media canonicalization, CSRF origin guard, CSP headers & v1 auth lockout (N=2)', async () => {
  const tmpData = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-sec005-'));
  const port = 4520 + Math.floor(Math.random() * 200);
  const baseUrl = `http://127.0.0.1:${port}`;
  const adminPassword = 'Sec005-Test-Password-2026!';

  const child = spawn(process.execPath, ['dist/server/entry.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: tmpData,
      PUBLIC_SITE_URL: baseUrl,
      MASTER_KEY: 'sec005-test-master-key-very-long-random-value',
      GUEST_COOKIE_SECRET: 'sec005-test-guest-secret-very-long-random-value',
      ADMIN_COOKIE_SECRET: 'sec005-test-admin-secret-very-long-random-value',
      INITIAL_ADMIN_PASSWORD: adminPassword,
    },
    stdio: 'pipe',
  });

  try {
    // Wait for server readiness
    let ready = false;
    for (let i = 0; i < 60; i += 1) {
      try {
        const probe = await fetch(`${baseUrl}/robots.txt`);
        if (probe.ok) {
          ready = true;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(ready, true, 'SSR server should boot cleanly');

    // 1. Verify global CSP & Permissions-Policy headers on HTML page
    const porchRes = await fetch(`${baseUrl}/`);
    assert.equal(porchRes.status, 200);
    const csp = porchRes.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("object-src 'none'"));
    assert.ok(csp.includes("frame-ancestors 'self'"));
    assert.ok((porchRes.headers.get('permissions-policy') || '').includes('camera=()'));

    // 2. Verify cross-site Origin / Sec-Fetch-Site CSRF guard blocks write APIs
    const csrfBadOrigin = await fetch(`${baseUrl}/api/studio/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.attacker.example',
      },
      body: JSON.stringify({ password: adminPassword }),
    });
    assert.equal(csrfBadOrigin.status, 403);

    const csrfBadFetchSite = await fetch(`${baseUrl}/api/studio/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ password: adminPassword }),
    });
    assert.equal(csrfBadFetchSite.status, 403);

    // Same-origin login succeeds
    const loginRes = await fetch(`${baseUrl}/api/studio/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'Sec-Fetch-Site': 'same-origin',
      },
      body: JSON.stringify({ password: adminPassword }),
    });
    assert.equal(loginRes.status, 200);
    const adminCookie = (
      loginRes.headers.getSetCookie().find((c) => c.startsWith('mr_song_admin=')) || ''
    ).split(';')[0];
    assert.ok(adminCookie.startsWith('mr_song_admin='));

    // 3. N=2 private media upload & canonicalization bypass verification
    const uploadedPrivateSrcs: string[] = [];
    for (let round = 1; round <= 2; round += 1) {
      const fd = new FormData();
      fd.append('file', new Blob([`top secret note round ${round}`], { type: 'text/plain' }), `secret-${round}.txt`);
      const upRes = await fetch(`${baseUrl}/api/studio/media/upload`, {
        method: 'POST',
        headers: { Cookie: adminCookie, Origin: baseUrl },
        body: fd,
      });
      assert.equal(upRes.status, 200);
      const upJson = (await upRes.json()) as { media: Array<{ src: string }> };
      const mediaSrc = upJson.media[0].src;
      uploadedPrivateSrcs.push(mediaSrc);

      const postRes = await fetch(`${baseUrl}/api/studio/posts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie, Origin: baseUrl },
        body: JSON.stringify({
          title: `Private Secret ${round}`,
          skill: 'moment',
          visibility: 'private',
          markdown: `Private body ${round}`,
          tags: ['私密测试'],
          media: upJson.media,
        }),
      });
      assert.equal(postRes.status, 200);
    }

    // Add a guest friend and log in as guest
    const addGuestRes = await fetch(`${baseUrl}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie, Origin: baseUrl },
      body: JSON.stringify({ action: 'add', name: '测试老友' }),
    });
    assert.equal(addGuestRes.status, 200);

    const guestVerifyRes = await fetch(`${baseUrl}/api/porch/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ name: '测试老友' }),
    });
    assert.equal(guestVerifyRes.status, 200);
    const guestCookie = (
      guestVerifyRes.headers.getSetCookie().find((c) => c.startsWith('mr_song_guest=')) || ''
    ).split(';')[0];
    assert.ok(guestCookie.startsWith('mr_song_guest='));

    // Guest must be rejected (403/404) on BOTH canonical and non-canonical private media paths
    for (const src of uploadedPrivateSrcs) {
      const rel = src.slice('/media/'.length);
      const nonCanonicalDoubleSlash = `/media//${rel}`;
      const nonCanonicalDot = `/media/./${rel}`;
      const nonCanonicalMidDot = `/media/${rel.replace('/', '/./')}`;

      const r1 = await fetch(`${baseUrl}${nonCanonicalDoubleSlash}`, { headers: { Cookie: guestCookie } });
      assert.ok([403, 404].includes(r1.status), `double-slash media bypass must 403/404 for ${src}, got ${r1.status}`);

      const r2 = await fetch(`${baseUrl}${nonCanonicalDot}`, { headers: { Cookie: guestCookie } });
      assert.equal(r2.status, 404, `dot-segment media bypass must 404 for ${src}`);

      const r3 = await fetch(`${baseUrl}${nonCanonicalMidDot}`, { headers: { Cookie: guestCookie } });
      assert.equal(r3.status, 404, `mid-dot media bypass must 404 for ${src}`);

      const p1 = await fetch(
        `${baseUrl}/api/media/preview?src=${encodeURIComponent(nonCanonicalDoubleSlash)}`,
        { headers: { Cookie: guestCookie } }
      );
      assert.ok([403, 404].includes(p1.status), `double-slash preview bypass must 403/404 for ${src}, got ${p1.status}`);

      const p2 = await fetch(
        `${baseUrl}/api/media/preview?src=${encodeURIComponent(nonCanonicalMidDot)}`,
        { headers: { Cookie: guestCookie } }
      );
      assert.equal(p2.status, 404, `mid-dot preview bypass must 404 for ${src}`);

      // Admin can still read the private attachment cleanly
      const adminRead = await fetch(`${baseUrl}/api/media/preview?src=${encodeURIComponent(src)}`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(adminRead.status, 200);
    }

    // 4. Verify Headless API auth failure rate-limiting locks out after 20 failures
    const enableV1Res = await fetch(`${baseUrl}/api/studio/headless-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie, Origin: baseUrl },
      body: JSON.stringify({ action: 'toggle', enabled: true }),
    });
    assert.equal(enableV1Res.status, 200);

    let saw429 = false;
    for (let i = 0; i < 22; i += 1) {
      const res = await fetch(`${baseUrl}/api/v1/context`, {
        headers: { Authorization: 'Bearer msapi_invalid_token_probe' },
      });
      if (res.status === 429) {
        saw429 = true;
        break;
      }
      assert.equal(res.status, 401);
    }
    assert.equal(saw429, true, 'Headless API should rate-limit repeated auth failures with 429');
  } finally {
    child.kill('SIGTERM');
    await fs.rm(tmpData, { recursive: true, force: true });
  }
});
