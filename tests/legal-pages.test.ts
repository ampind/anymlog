import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import { resolveLegalMarkdown } from '../src/lib/legal-templates';

test('legal-001 unit: default bilingual templates interpolate site metadata & contactEmail cleanly', () => {
  const zh = resolveLegalMarkdown(
    'privacy',
    'zh',
    { siteName: '张三的博客', ownerName: '张三', contactEmail: 'hello@example.com' },
    'https://blog.example.com'
  );
  assert.ok(zh.includes('张三的博客'));
  assert.ok(zh.includes('https://blog.example.com'));
  assert.ok(zh.includes('hello@example.com'));
  assert.ok(zh.includes('drive.file'));
  assert.ok(zh.includes('Google API Services User Data Policy'));

  const en = resolveLegalMarkdown(
    'privacy',
    'en',
    { siteName: 'AnyMlog', ownerName: 'Alice' },
    'https://alice.blog'
  );
  assert.ok(en.includes('AnyMlog'));
  assert.ok(en.includes('Limited Use requirements'));
  assert.ok(!en.includes('mailto:'));

  const customTerms = resolveLegalMarkdown(
    'terms',
    'zh',
    {
      siteName: 'AnyMlog',
      ownerName: 'Alice',
      legal: { termsZh: '自定义服务条款：{siteName} 版权归 {ownerName} 所有。' },
    },
    'https://alice.blog'
  );
  assert.equal(customTerms, '自定义服务条款：AnyMlog 版权归 Alice 所有。');
});

test('legal-001 HTTP E2E: /privacy and /terms bypass porch auth (200 OK) and reflect custom N=2 edits', async () => {
  const tmpData = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-legal-e2e-'));
  const port = 4680 + Math.floor(Math.random() * 150);
  const baseUrl = `http://127.0.0.1:${port}`;
  const adminPassword = 'Legal-Test-Password-2026!';

  const child = spawn(process.execPath, ['dist/server/entry.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: tmpData,
      PUBLIC_SITE_URL: baseUrl,
      MASTER_KEY: 'legal-test-master-key-very-long-random-value-2026',
      GUEST_COOKIE_SECRET: 'legal-test-guest-secret-very-long-random-value',
      ADMIN_COOKIE_SECRET: 'legal-test-admin-secret-very-long-random-value',
      INITIAL_ADMIN_PASSWORD: adminPassword,
    },
    stdio: 'pipe',
  });

  try {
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
    assert.equal(ready, true);

    // Unauthenticated visitor / Google OAuth crawler can directly open /privacy and /terms
    const privRes = await fetch(`${baseUrl}/privacy`);
    assert.equal(privRes.status, 200);
    const privHtml = await privRes.text();
    assert.ok(privHtml.includes('隐私权政策'));
    assert.ok(privHtml.includes('Privacy Policy'));
    assert.ok(privHtml.includes('Google API Services User Data Policy'));

    const termsRes = await fetch(`${baseUrl}/terms`);
    assert.equal(termsRes.status, 200);
    const termsHtml = await termsRes.text();
    assert.ok(termsHtml.includes('服务条款'));
    assert.ok(termsHtml.includes('Terms of Service'));

    // Login as admin and customize contactEmail + privacyZh / termsEn (N=2 persistence)
    const loginRes = await fetch(`${baseUrl}/api/studio/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ password: adminPassword }),
    });
    const adminCookie = (
      loginRes.headers.getSetCookie().find((c) => c.startsWith('mr_song_admin=')) || ''
    ).split(';')[0];

    for (let round = 1; round <= 2; round += 1) {
      const saveRes = await fetch(`${baseUrl}/api/studio/site`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie, Origin: baseUrl },
        body: JSON.stringify({
          contactEmail: `owner${round}@example.com`,
          legal: {
            privacyZh: `## 自定义隐私声明第 ${round} 版\n联系邮箱：{contactEmail}`,
            termsEn: `## Custom Terms Round ${round}\nSite: {siteUrl}`,
          },
        }),
      });
      assert.equal(saveRes.status, 200);
    }

    const updatedPriv = await (await fetch(`${baseUrl}/privacy`)).text();
    assert.ok(updatedPriv.includes('自定义隐私声明第 2 版'));
    assert.ok(updatedPriv.includes('owner2@example.com'));

    const updatedTerms = await (await fetch(`${baseUrl}/terms`)).text();
    assert.ok(updatedTerms.includes('Custom Terms Round 2'));
    assert.ok(updatedTerms.includes(baseUrl));
  } finally {
    child.kill('SIGTERM');
    await fs.rm(tmpData, { recursive: true, force: true });
  }
});
