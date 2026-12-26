import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

function buildCleanEnv(dataDir: string, port: number): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(port),
    DATA_DIR: dataDir,
    DISABLE_FS_WATCH: '1',
    MASTER_KEY: 'setup-e2e-master-key-32-chars-minimum-0001',
    GUEST_COOKIE_SECRET: 'setup-e2e-guest-secret-32-chars-min-0002',
    ADMIN_COOKIE_SECRET: 'setup-e2e-admin-secret-32-chars-min-0003',
  };
  delete env.INITIAL_ADMIN_PASSWORD;
  delete env.STUDIO_PATH;
  delete env.PUBLIC_SITE_URL;
  return env;
}

async function waitForServer(base: string): Promise<void> {
  for (let i = 0; i < 45; i++) {
    try {
      const res = await fetch(`${base}/robots.txt`);
      if (res.status === 200) return;
    } catch (err) {
      void err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`SSR server at ${base} did not start in time`);
}

function stopProcess(proc: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (proc.exitCode !== null || proc.killed) {
      resolve();
      return;
    }
    proc.once('exit', () => resolve());
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill('SIGKILL');
      resolve();
    }, 2000);
  });
}

test('Setup Wizard: first-boot gate, 3-step initialization, permanent lockout, and N=2 restart persistence', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-setup-e2e-'));
  const port = 4496;
  const base = `http://127.0.0.1:${port}`;

  const proc1 = spawn('node', ['./dist/server/entry.mjs'], {
    env: buildCleanEnv(dataDir, port),
    stdio: 'pipe',
  });

  try {
    await waitForServer(base);

    // 1. Uninitialized instance redirects pages to /setup and blocks APIs with 503
    const rootRes = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(rootRes.status, 302);
    assert.equal(rootRes.headers.get('location'), '/setup');

    const tlRes = await fetch(`${base}/timeline`, { redirect: 'manual' });
    assert.equal(tlRes.status, 302);
    assert.equal(tlRes.headers.get('location'), '/setup');

    const blockedApi = await fetch(`${base}/api/porch/verify`, { method: 'POST' });
    assert.equal(blockedApi.status, 503);

    // 2. GET /setup renders Stitch v30 wizard with user-approved copy
    const setupPageRes = await fetch(`${base}/setup`);
    assert.equal(setupPageRes.status, 200);
    const setupHtml = await setupPageRes.text();
    assert.ok(setupHtml.includes('AI 驱动写作的轻博客，对话即成文，数据自动备份至自有云盘。'));
    assert.ok(setupHtml.includes('基础设置'));
    assert.ok(setupHtml.includes('管理员密码'));
    assert.ok(setupHtml.includes('AI 设置（选填）'));
    assert.ok(setupHtml.includes('通过对话即可写博客，把你的碎片想法理顺成文。'));
    assert.ok(setupHtml.includes('以上所有设置完成后，均可随时在后台管理页自由修改。'));

    const statusBefore = await (await fetch(`${base}/api/setup`)).json();
    assert.equal(statusBefore.ok, true);
    assert.equal(statusBefore.initialized, false);

    // 3. Reject weak password (<8 chars)
    const weakRes = await fetch(`${base}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        siteName: '星辰笔记',
        ownerName: '星辰',
        adminPassword: 'short',
      }),
    });
    assert.equal(weakRes.status, 400);

    // 4. Complete full setup (base info + password + custom studioPath + optional LLM)
    const submitRes = await fetch(`${base}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        siteName: '星辰笔记',
        ownerName: '星辰',
        siteUrl: 'https://star.example.com',
        timeZone: 'America/New_York',
        contactEmail: 'star@example.com',
        adminPassword: 'StarPassword2026!',
        studioPath: '/my-desk',
        llm: {
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o',
          apiKey: 'sk-setup-test-key-123456',
        },
      }),
    });
    assert.equal(submitRes.status, 200);
    const submitJson = await submitRes.json();
    assert.equal(submitJson.ok, true);
    assert.equal(submitJson.studioPath, '/my-desk');

    const adminCookie =
      submitRes.headers
        .getSetCookie()
        .find((c) => c.startsWith('mr_song_admin=') && !c.includes('1970'))
        ?.split(';')[0] || '';
    assert.ok(adminCookie.startsWith('mr_song_admin='), 'Setup must issue mr_song_admin cookie');

    // 5. Permanent lockout immediately after initialization
    const setupAfterRes = await fetch(`${base}/setup`, { redirect: 'manual' });
    assert.equal(setupAfterRes.status, 302);
    assert.equal(setupAfterRes.headers.get('location'), '/');

    const repeatPostRes = await fetch(`${base}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminPassword: 'AnotherPassword999!' }),
    });
    assert.equal(repeatPostRes.status, 403);

    const repeatGetRes = await fetch(`${base}/api/setup`);
    assert.equal(repeatGetRes.status, 403);

    // 6. Verify custom studioPath & persisted siteConfig on /privacy
    const oldStudioRes = await fetch(`${base}/studio`, { headers: { Cookie: adminCookie } });
    assert.equal(oldStudioRes.status, 404);

    const newStudioRes = await fetch(`${base}/my-desk`, { headers: { Cookie: adminCookie } });
    assert.equal(newStudioRes.status, 200);

    const privacyRes = await fetch(`${base}/privacy`);
    assert.equal(privacyRes.status, 200);
    const privacyHtml = await privacyRes.text();
    assert.ok(privacyHtml.includes('星辰笔记'));
    assert.ok(privacyHtml.includes('star@example.com'));
    assert.ok(privacyHtml.includes('https://star.example.com'));
  } finally {
    await stopProcess(proc1);
  }

  // 7. N=2 Persistence across server restart (still without INITIAL_ADMIN_PASSWORD)
  const proc2 = spawn('node', ['./dist/server/entry.mjs'], {
    env: buildCleanEnv(dataDir, port),
    stdio: 'pipe',
  });

  try {
    await waitForServer(base);

    const rootAfterRestart = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(rootAfterRestart.status, 200, 'Initialized site must bypass /setup after restart');

    const lockedAfterRestart = await fetch(`${base}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminPassword: 'HijackPassword999!' }),
    });
    assert.equal(lockedAfterRestart.status, 403, '/api/setup must stay permanently locked after restart');

    const loginRes = await fetch(`${base}/api/studio/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'StarPassword2026!' }),
    });
    assert.equal(loginRes.status, 200, 'Admin password set during /setup must work after restart');
  } finally {
    await stopProcess(proc2);
    await fs.rm(dataDir, { recursive: true, force: true });
  }
});
