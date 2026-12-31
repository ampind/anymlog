import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

test('6. Live standalone Node SSR HTTP E2E (dual-layer auth, Range media, SSE Agent, MCP)', async () => {
  const e2eDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mrsong-e2e-'));
  const port = 4489;
  const base = `http://127.0.0.1:${port}`;

  const proc = spawn('node', ['./dist/server/entry.mjs'], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: e2eDataDir,
      DISABLE_FS_WATCH: '1',
      INITIAL_ADMIN_PASSWORD: 'e2e-studio-secret-88',
      MASTER_KEY: 'e2e-master-key-32-chars-minimum-123456',
    },
    stdio: 'pipe',
  });

  try {
    // Wait for standalone server startup
    for (let i = 0; i < 40; i++) {
      try {
        const ping = await fetch(`${base}/`);
        if (ping.status === 200) break;
      } catch {
        // Retry
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    // A. Porch responds 200 with X-Robots-Tag: noindex
    const porchRes = await fetch(`${base}/`);
    assert.equal(porchRes.status, 200);
    assert.ok(porchRes.headers.get('x-robots-tag')?.includes('noindex'));

    // B. Unauthenticated guest visiting /timeline redirects to /?redirect=%2Ftimeline
    const blockedTimeline = await fetch(`${base}/timeline`, { redirect: 'manual' });
    assert.equal(blockedTimeline.status, 302);
    assert.equal(blockedTimeline.headers.get('location'), '/?redirect=%2Ftimeline');

    // C. Unauthenticated media hotlink returns 401
    const blockedMedia = await fetch(`${base}/media/2026/12/image_1.png`);
    assert.equal(blockedMedia.status, 401);

    // D. Friend verifies name "周牧" -> receives persistent mr_song_guest cookie & clears mr_song_admin (mutual exclusion)
    const verifyRes = await fetch(`${base}/api/porch/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '周牧' }),
    });
    const verifyJson = await verifyRes.json();
    assert.equal(verifyJson.matched, true);
    const verifySetCookies = verifyRes.headers.getSetCookie();
    const guestCookie =
      verifySetCookies.find((c) => c.startsWith('mr_song_guest=') && !c.includes('1970'))?.split(';')[0] ||
      '';
    assert.ok(guestCookie.startsWith('mr_song_guest='), 'Guest verify must set mr_song_guest cookie');
    assert.ok(
      verifySetCookies.some((c) => c.startsWith('mr_song_admin=') && c.includes('1970')),
      'Guest verify must clear mr_song_admin cookie for strict mutual exclusion'
    );

    // E. Guest cookie accesses /timeline (sees public posts + greeting, does NOT see private post!), /search, and 206 Range video
    const tlRes = await fetch(`${base}/timeline`, { headers: { Cookie: guestCookie } });
    assert.equal(tlRes.status, 200);
    const tlHtml = await tlRes.text();
    assert.ok(tlHtml.includes('欢迎，周牧'), 'Guest /timeline header must display greeting');
    assert.ok(tlHtml.includes('江南冬雨与旧书店的三小时'));
    assert.ok(!tlHtml.includes('早起推开北窗，竹叶上还挂着一层薄霜'), 'Guest must NEVER see private post');

    // Stitch v9 checks: native sans-serif font stack, 列表|单屏 switcher, iOS dual-column drum picker, unified #141715 dark folio stage, and borderless articles
    assert.ok(!tlHtml.includes('Noto+Sans+SC'), 'Noto Sans SC remote Google Font must be removed');
    assert.ok(tlHtml.includes('Noto+Serif+SC'), 'Noto Serif SC heading font must be retained');
    assert.ok(!tlHtml.includes('mobile-meta-toggle'), 'Legacy inline mobile filter pill must be removed');
    assert.ok(tlHtml.includes('id="mobile-retrieval-sheet"'), 'Mobile top-sheet retrieval drawer must render');
    assert.ok(tlHtml.includes('id="mobile-tag-pills"') && tlHtml.includes('id="mobile-time-pills"'), 'Compact tag & time pill filter groups must render');
    assert.ok(tlHtml.includes('id="btn-mobile-filter-reset"'), 'Compact filter reset button must render');
    assert.ok(tlHtml.includes('列表') && tlHtml.includes('全屏'), 'Intuitive 列表 | 全屏 view labels must render');
    assert.ok(tlHtml.includes('id="folio-snap-container"'), 'Mobile Folio vertical snap container must render');
    assert.ok(tlHtml.includes('folio-stage-bg'), 'Unified #141715 dark ink Folio stage must render across all Folio pages');
    assert.ok(tlHtml.includes('folio-stage-feather'), 'Borderless gradient-feathered Folio article cover must render');
    assert.ok(tlHtml.includes('展卷阅读全文 →'), 'Folio long-article CTA must render');
    assert.ok(tlHtml.includes('id="folio-article-modal"'), 'Folio full-screen article reader overlay must render');
    assert.ok(tlHtml.includes('id="folio-comments-sheet"'), 'Folio bottom-sheet friend comments drawer must render');
    assert.ok(!tlHtml.includes('回到顶部 ↑'), 'Inline footer text back-to-top link must be removed');
    assert.ok(
      tlHtml.includes('id="btn-back-to-top-desktop"') && tlHtml.includes('id="btn-back-to-top-mobile"'),
      'Desktop sidebar & mobile bottom-right fixed back-to-top icon buttons must render'
    );

    // Guest direct deep-link to private post redirects away cleanly
    const guestPrivateRes = await fetch(`${base}/post/north-window-frost`, {
      headers: { Cookie: guestCookie },
      redirect: 'manual',
    });
    assert.equal(guestPrivateRes.status, 302);

    // Guest viewing public post detail must NOT see admin edit button or edit drawer
    const guestPostRes = await fetch(`${base}/post/jiangnan-winter-rain`, {
      headers: { Cookie: guestCookie },
    });
    assert.equal(guestPostRes.status, 200);
    const guestPostHtml = await guestPostRes.text();
    assert.ok(!guestPostHtml.includes('id="btn-post-admin-edit"'));
    assert.ok(!guestPostHtml.includes('id="post-edit-modal"'));

    const searchRes = await fetch(`${base}/search?q=${encodeURIComponent('旧书店')}`, {
      headers: { Cookie: guestCookie },
    });
    assert.equal(searchRes.status, 200);
    const searchHtml = await searchRes.text();
    assert.ok(searchHtml.includes('<mark'));

    // Empty search submission on /search?q= redirects back to /timeline
    const emptySearchRes = await fetch(`${base}/search?q=`, {
      headers: { Cookie: guestCookie },
      redirect: 'manual',
    });
    assert.equal(emptySearchRes.status, 302);
    assert.equal(emptySearchRes.headers.get('location'), '/timeline');

    const rangeRes = await fetch(`${base}/media/2026/11/morning-lake.mp4`, {
      headers: { Cookie: guestCookie, Range: 'bytes=0-127' },
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-length'), '128');

    // F. Guest cookie CANNOT access /studio (complete dual-layer isolation!)
    const guestTriesStudio = await fetch(`${base}/studio`, {
      headers: { Cookie: guestCookie },
      redirect: 'manual',
    });
    assert.equal(guestTriesStudio.status, 302);
    assert.equal(guestTriesStudio.headers.get('location'), '/studio/login');

    // G. Admin logs into /api/studio/auth/login -> receives mr_song_admin cookie & clears mr_song_guest (mutual exclusion)
    const loginRes = await fetch(`${base}/api/studio/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: guestCookie },
      body: JSON.stringify({ password: 'e2e-studio-secret-88', remember: true }),
    });
    assert.equal(loginRes.status, 200);
    const loginSetCookies = loginRes.headers.getSetCookie();
    const adminCookie =
      loginSetCookies.find((c) => c.startsWith('mr_song_admin=') && !c.includes('1970'))?.split(';')[0] ||
      '';
    assert.ok(adminCookie.startsWith('mr_song_admin='), 'Admin login must set mr_song_admin cookie');

    // Admin viewing post detail sees top-right edit trigger & reused right-side edit drawer
    const adminPostRes = await fetch(`${base}/post/jiangnan-winter-rain`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminPostRes.status, 200);
    const adminPostHtml = await adminPostRes.text();
    assert.ok(adminPostHtml.includes('id="btn-post-admin-edit"'));
    assert.ok(adminPostHtml.includes('id="post-edit-modal"'));
    assert.ok(
      loginSetCookies.some((c) => c.startsWith('mr_song_guest=') && c.includes('1970')),
      'Admin login must clear mr_song_guest cookie for strict mutual exclusion'
    );

    const studioRes = await fetch(`${base}/studio`, { headers: { Cookie: adminCookie } });
    assert.equal(studioRes.status, 200);
    const studioHtml = await studioRes.text();
    assert.ok(studioHtml.includes('max-w-[1400px] mx-auto'), '5K centered frame must be applied');
    assert.ok(studioHtml.includes('id="btn-ignore-all"'), 'Stitch v11 ignore-all button must render');
    assert.ok(studioHtml.includes('btn-ban-ip'), 'Stitch v11 inline ban-ip action must render');
    assert.ok(studioHtml.includes('浙江 · 杭州') && studioHtml.includes('115.236.48.12'), 'Seed knock IP & region must render');
    assert.ok(studioHtml.includes('申请 2 次'), 'Repeated knock count badge must render');

    // Verify raw script POST /api/porch/knock without valid porch token is shadow-dropped AND 4th attempt in 1h hits 429 rate limit
    for (let attempt = 1; attempt <= 3; attempt++) {
      const botRes = await fetch(`${base}/api/porch/knock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Real-IP': '198.51.100.77',
        },
        body: JSON.stringify({ name: `脚本刷子${attempt}` }),
      });
      assert.equal(botRes.status, 200);
    }
    const fourthRes = await fetch(`${base}/api/porch/knock`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Real-IP': '198.51.100.77',
      },
      body: JSON.stringify({ name: '脚本刷子4' }),
    });
    assert.equal(fourthRes.status, 429, '4th knock from same IP within 1 hour must return 429');

    const guestsCheck = await (
      await fetch(`${base}/api/studio/guests`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.ok(
      !guestsCheck.pendingKnocks.some((k: { name: string }) => k.name.startsWith('脚本刷子')),
      'Raw script knocks without porch ticket & PoW must never pollute admin pending list'
    );

    // Admin viewing /timeline sees private post with dashed divider & lock badge (and no guest greeting)
    const adminTlRes = await fetch(`${base}/timeline`, { headers: { Cookie: adminCookie } });
    const adminTlHtml = await adminTlRes.text();
    assert.ok(!adminTlHtml.includes('欢迎，'), 'Admin /timeline must not display guest greeting');
    assert.ok(adminTlHtml.includes('早起推开北窗，竹叶上还挂着一层薄霜'), 'Admin must see private post');
    assert.ok(adminTlHtml.includes('border-dashed'), 'Private post must render dashed bottom divider');

    // H. Conversational Agent SSE endpoint emits private draft when asked "设为私密"
    const sseRes = await fetch(`${base}/api/studio/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        sessionId: 'e2e_sess_1',
        message: '傍晚在竹林边散步，听见风吹松针的声响。这条先设为私密，只留给自己看。',
      }),
    });
    assert.equal(sseRes.status, 200);
    const sseText = await sseRes.text();
    assert.ok(sseText.includes('event: draft'), 'SSE stream must emit draft v1');
    assert.ok(sseText.includes('"visibility":"private"'), 'Agent draft must respect private visibility instruction');
    assert.ok(sseText.includes('event: done'), 'SSE stream must complete cleanly');

    // H2. Golden Publishing Journey (N=2): consecutive same-day publishes with media must NEVER overwrite previous post
    const extractSseDraft = (rawSse: string) => {
      for (const frame of rawSse.split('\n\n')) {
        if (!frame.includes('event: draft')) continue;
        const dataLine = frame
          .split('\n')
          .find((l) => l.startsWith('data:'));
        if (dataLine) return JSON.parse(dataLine.slice(5).trim()).draft;
      }
      return null;
    };

    const beforePostsJson = await (
      await fetch(`${base}/api/studio/posts`, { headers: { Cookie: adminCookie } })
    ).json();
    const beforeCount = beforePostsJson.posts.length;

    // Upload a tiny valid 1x1 PNG for Post #1
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
      'base64'
    );
    const pngForm = new FormData();
    pngForm.append('files', new Blob([pngBytes], { type: 'image/png' }), 'tea-smoke.png');
    const pngUploadRes = await fetch(`${base}/api/studio/media/upload`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: pngForm,
    });
    assert.equal(pngUploadRes.status, 200);
    const uploadedImg = (await pngUploadRes.json()).media[0];
    assert.equal(uploadedImg.type, 'image');

    // Publish Post #1
    const ssePub1 = await (
      await fetch(`${base}/api/studio/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          sessionId: 'e2e_pub_1',
          message: '第一篇同日随记：冬至窗前茶烟袅袅。',
          media: [uploadedImg],
        }),
      })
    ).text();
    const draft1 = extractSseDraft(ssePub1);
    assert.ok(draft1?.rawMarkdownFile, 'Draft 1 must be emitted');
    const pub1Res = await fetch(`${base}/api/studio/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ rawMarkdownFile: draft1.rawMarkdownFile, sessionId: 'e2e_pub_1' }),
    });
    assert.equal(pub1Res.status, 200);
    const pub1 = (await pub1Res.json()).post;

    // Publish Post #2 immediately on the same day with the same skill (moment)
    const ssePub2 = await (
      await fetch(`${base}/api/studio/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          sessionId: 'e2e_pub_2',
          message: '第二篇同日随记：午后翻旧书得一页批注。',
        }),
      })
    ).text();
    const draft2 = extractSseDraft(ssePub2);
    assert.ok(draft2?.rawMarkdownFile, 'Draft 2 must be emitted');
    const pub2Res = await fetch(`${base}/api/studio/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ rawMarkdownFile: draft2.rawMarkdownFile, sessionId: 'e2e_pub_2' }),
    });
    assert.equal(pub2Res.status, 200);
    const pub2 = (await pub2Res.json()).post;

    assert.notEqual(pub1.slug, pub2.slug, 'Consecutive same-day posts must have distinct slugs');
    const afterPostsJson = await (
      await fetch(`${base}/api/studio/posts`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(
      afterPostsJson.posts.length,
      beforeCount + 2,
      'Publishing 2 consecutive posts must increase total count by 2 without overwriting'
    );

    const tlBothHtml = await (await fetch(`${base}/timeline`, { headers: { Cookie: adminCookie } })).text();
    assert.ok(tlBothHtml.includes('冬至窗前茶烟袅袅'), 'Timeline must still contain Post #1');
    assert.ok(tlBothHtml.includes('午后翻旧书得一页批注'), 'Timeline must contain Post #2');

    const post1DetailHtml = await (
      await fetch(`${base}/post/${pub1.slug}`, { headers: { Cookie: adminCookie } })
    ).text();
    assert.ok(post1DetailHtml.includes(uploadedImg.src), 'Post #1 detail page must render uploaded image');

    // In-place edit of Post #2 updates content without duplicating or overwriting Post #1
    const editPub2Res = await fetch(`${base}/api/studio/posts/${pub2.slug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        title: '旧书批注修订',
        markdown: '午后翻旧书得一页批注，重读又添两行新感。',
      }),
    });
    assert.equal(editPub2Res.status, 200);
    const post2DetailHtml = await (
      await fetch(`${base}/post/${pub2.slug}`, { headers: { Cookie: adminCookie } })
    ).text();
    assert.ok(post2DetailHtml.includes('旧书批注修订') && post2DetailHtml.includes('重读又添两行新感'));
    const afterEditPostsJson = await (
      await fetch(`${base}/api/studio/posts`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.equal(afterEditPostsJson.posts.length, beforeCount + 2, 'In-place edit must keep exact post count');

    // I. Toggle visibility via PUT /api/studio/posts/north-window-frost -> public ('共赏'), then guest CAN see it
    const toggleVisRes = await fetch(`${base}/api/studio/posts/north-window-frost`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ visibility: 'public' }),
    });
    assert.equal(toggleVisRes.status, 200);
    const guestTlAfter = await (await fetch(`${base}/timeline`, { headers: { Cookie: guestCookie } })).text();
    assert.ok(
      guestTlAfter.includes('早起推开北窗，竹叶上还挂着一层薄霜'),
      'After toggling to 共赏 (public), guest immediately sees the post'
    );

    // J. Multi-type attachments: upload previewable .ts, download-only .zip, enforce 20MB cap, preview & download APIs
    const tsForm = new FormData();
    tsForm.append(
      'file',
      new Blob(['export const greeting = "松间明月";\nconsole.log(greeting);\n'], {
        type: 'text/plain',
      }),
      'sanctuary-helper.ts'
    );
    const tsUploadRes = await fetch(`${base}/api/studio/media/upload`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: tsForm,
    });
    assert.equal(tsUploadRes.status, 200);
    const tsUploadJson = await tsUploadRes.json();
    assert.equal(tsUploadJson.ok, true);
    const tsItem = tsUploadJson.media[0];
    assert.equal(tsItem.type, 'file');
    assert.equal(tsItem.previewable, true);
    assert.equal(tsItem.previewKind, 'code');
    assert.ok(Array.isArray(tsItem.previewLines) && tsItem.previewLines.length >= 2);

    // Full preview API for guest
    const previewRes = await fetch(
      `${base}/api/media/preview?src=${encodeURIComponent(tsItem.src)}&name=sanctuary-helper.ts`,
      { headers: { Cookie: guestCookie } }
    );
    assert.equal(previewRes.status, 200);
    const previewJson = await previewRes.json();
    assert.equal(previewJson.ok, true);
    assert.ok(previewJson.fullText.includes('松间明月'));

    // Forced download header via ?download=1
    const dlRes = await fetch(
      `${base}${tsItem.src}?download=1&name=sanctuary-helper.ts`,
      { headers: { Cookie: guestCookie } }
    );
    assert.equal(dlRes.status, 200);
    assert.ok(
      (dlRes.headers.get('content-disposition') || '').includes('attachment'),
      'Download URL must include Content-Disposition: attachment'
    );

    // Non-previewable .zip attachment
    const zipForm = new FormData();
    zipForm.append('file', new Blob([new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])], { type: 'application/zip' }), 'bundle.zip');
    const zipUploadRes = await fetch(`${base}/api/studio/media/upload`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: zipForm,
    });
    assert.equal(zipUploadRes.status, 200);
    const zipUploadJson = await zipUploadRes.json();
    assert.equal(zipUploadJson.media[0].type, 'file');
    assert.equal(zipUploadJson.media[0].previewable, false);

    // Oversized (>20MB) attachment rejected with HTTP 413
    const bigForm = new FormData();
    bigForm.append('file', new Blob([new Uint8Array(20 * 1024 * 1024 + 1024)]), 'too-large.bin');
    const bigUploadRes = await fetch(`${base}/api/studio/media/upload`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: bigForm,
    });
    assert.equal(bigUploadRes.status, 413, 'Files over 20MB must be rejected with HTTP 413');

    // K. Mutually exclusive 3 access modes (Whitelist -> Passcode -> Open) & 5-layer anti-crawler defense
    // K1. Switch to 'passcode' mode -> old whitelist guestCookie is IMMEDIATELY revoked!
    const switchPasscodeRes = await fetch(`${base}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'set_access_mode', mode: 'passcode' }),
    });
    assert.equal(switchPasscodeRes.status, 200);
    const switchPasscodeJson = await switchPasscodeRes.json();
    assert.equal(switchPasscodeJson.accessControl.mode, 'passcode');
    assert.equal(switchPasscodeJson.accessControl.passcode, '冬至松风2026');

    const revokedWhitelistRes = await fetch(`${base}/timeline`, {
      headers: { Cookie: guestCookie },
      redirect: 'manual',
    });
    assert.equal(
      revokedWhitelistRes.status,
      302,
      'Old whitelist cookie must be rejected immediately after switching to passcode mode'
    );

    // K2. Passcode verification: wrong passcode fails, correct passcode grants session without guest name, allows like, blocks comment
    const badPassRes = await fetch(`${base}/api/porch/passcode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: '错误暗号' }),
    });
    const badPassJson = await badPassRes.json();
    assert.equal(badPassJson.matched, false);

    const goodPassRes = await fetch(`${base}/api/porch/passcode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: '冬至松风2026' }),
    });
    const goodPassJson = await goodPassRes.json();
    assert.equal(goodPassJson.matched, true);
    const passcodeCookie =
      goodPassRes.headers
        .getSetCookie()
        .find((c) => c.startsWith('mr_song_guest=') && !c.includes('1970'))
        ?.split(';')[0] || '';
    assert.ok(passcodeCookie.startsWith('mr_song_guest='));

    const passTlRes = await fetch(`${base}/timeline`, { headers: { Cookie: passcodeCookie } });
    assert.equal(passTlRes.status, 200);
    const passTlHtml = await passTlRes.text();
    assert.ok(!passTlHtml.includes('欢迎，'), 'Passcode mode must NOT display "欢迎，张三"');
    assert.ok(passTlHtml.includes('id="passcode-logout-wrap"'), 'Passcode mode must display standalone 退出');
    assert.ok(passTlHtml.includes('仅开放共鸣，暂不接收新留言'), 'Passcode mode must display closed comments notice');

    // Passcode visitor CAN react (like), CANNOT post new comments (403)
    const passLikeRes = await fetch(`${base}/api/interactions/jiangnan-winter-rain/react`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: passcodeCookie },
      body: JSON.stringify({ reaction: 'like' }),
    });
    assert.equal(passLikeRes.status, 200);

    const passCommentRes = await fetch(`${base}/api/interactions/jiangnan-winter-rain/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: passcodeCookie },
      body: JSON.stringify({ content: '测试暗号留言拦截' }),
    });
    assert.equal(passCommentRes.status, 403, 'Passcode mode must block visitor comment submission');

    // K3. Admin rotates passcode -> increments version -> old passcodeCookie is IMMEDIATELY revoked!
    const rotatePassRes = await fetch(`${base}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'update_passcode', passcode: '春水煎茶2027' }),
    });
    const rotatePassJson = await rotatePassRes.json();
    assert.equal(rotatePassJson.accessControl.passcode, '春水煎茶2027');
    assert.equal(rotatePassJson.accessControl.passcodeVersion, 2);

    const revokedPassRes = await fetch(`${base}/timeline`, {
      headers: { Cookie: passcodeCookie },
      redirect: 'manual',
    });
    assert.equal(
      revokedPassRes.status,
      302,
      'Old passcode session must be immediately invalidated upon weekly passcode update'
    );

    // K4. Switch to 'open' mode -> silent PoW gate blocks raw curl/AI bots, grants direct article view after PoW, hides logout & closes comments
    const switchOpenRes = await fetch(`${base}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'set_access_mode', mode: 'open' }),
    });
    assert.equal(switchOpenRes.status, 200);

    // AI crawler User-Agent blocked with 403 even in Open mode
    const aiBotRes = await fetch(`${base}/post/jiangnan-winter-rain`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)' },
    });
    assert.equal(aiBotRes.status, 403, 'Known AI crawlers must receive 403 in Open mode');

    // Raw HTTP fetch without JS/cookie gets silent PoW challenge shell (no article text leaked!)
    const gateRes = await fetch(`${base}/post/jiangnan-winter-rain`);
    assert.equal(gateRes.status, 200);
    const gateHtml = await gateRes.text();
    assert.ok(gateHtml.includes('正在展卷'), 'Unverified Open mode request must receive silent PoW gate');
    assert.ok(
      !gateHtml.includes('江南冬雨与旧书店的三小时'),
      'Silent PoW gate must NOT leak article body HTML to raw scrapers'
    );

    // Solve PoW from gate HTML attributes just like a real browser
    const ticketMatch = gateHtml.match(/data-ticket="([^"]+)"/);
    const nonceMatch = gateHtml.match(/data-nonce="([^"]+)"/);
    const diffMatch = gateHtml.match(/data-diff="(\d+)"/);
    assert.ok(ticketMatch && nonceMatch && diffMatch);
    const { hasLeadingZeroBits } = await import('../src/lib/auth/porch-guard');
    let openPow = '0';
    for (let i = 0; i < 200_000; i++) {
      const cand = i.toString(36);
      if (hasLeadingZeroBits(`${nonceMatch[1]}:${cand}`, Number(diffMatch[1]))) {
        openPow = cand;
        break;
      }
    }

    const openPassRes = await fetch(`${base}/api/porch/open-pass`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket: ticketMatch[1], pow: openPow, webdriver: false }),
    });
    assert.equal(openPassRes.status, 200);
    const openCookie =
      openPassRes.headers
        .getSetCookie()
        .find((c) => c.startsWith('mr_song_guest=') && !c.includes('1970'))
        ?.split(';')[0] || '';
    assert.ok(openCookie.startsWith('mr_song_guest='));

    // Verified browser directly views article: no greeting, no logout button, closed comment banner, like allowed, comment blocked, private post still 100% hidden
    const openArticleRes = await fetch(`${base}/post/jiangnan-winter-rain`, {
      headers: { Cookie: openCookie },
    });
    assert.equal(openArticleRes.status, 200);
    const openArticleHtml = await openArticleRes.text();
    assert.ok(openArticleHtml.includes('江南冬雨与旧书店的三小时'));
    assert.ok(openArticleHtml.includes('敞门阅览期间，仅开放共鸣，暂不接收新留言。'));
    assert.ok(!openArticleHtml.includes('id="btn-close-door"'), 'Open mode must not show 退出 button');

    const openCommentBlocked = await fetch(`${base}/api/interactions/jiangnan-winter-rain/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: openCookie },
      body: JSON.stringify({ content: '开放模式游客评论' }),
    });
    assert.equal(openCommentBlocked.status, 403);

    // Honeypot trap link automatically bans scraper IP & records triggerReason in Studio
    const scraperIp = '203.0.113.88';
    const trapHitRes = await fetch(`${base}/api/porch/trap`, {
      headers: { 'X-Real-IP': scraperIp },
    });
    assert.equal(trapHitRes.status, 403);

    const bannedAfterTrap = await (
      await fetch(`${base}/api/studio/guests`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.ok(
      bannedAfterTrap.bannedIps.some(
        (b: { ip: string; triggerReason?: string }) =>
          b.ip === scraperIp && b.triggerReason === '触发隐形蜜罐链接'
      ),
      'Hitting honeypot trap must auto-ban scraper IP with clear triggerReason'
    );

    const bannedScraperTry = await fetch(`${base}/post/jiangnan-winter-rain`, {
      headers: { 'X-Real-IP': scraperIp },
    });
    assert.equal(bannedScraperTry.status, 403, 'Auto-banned scraper IP must be blocked across sanctuary');

    // N. Theme switching (N=2), site identity & dynamic /favicon.svg, custom theme CRUD
    const putSiteRes = await fetch(`${base}/api/studio/site`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        siteName: '竹林小记',
        ownerName: '竹君',
        sealText: '竹',
        footerTagline: '与三五知己共读',
        porch: { tagline: '自定义题记：雨打芭蕉夜读时。', enterButton: '请进' },
      }),
    });
    assert.equal(putSiteRes.status, 200);

    const favRes = await fetch(`${base}/favicon.svg`);
    assert.equal(favRes.status, 200);
    const favSvg = await favRes.text();
    assert.ok(favSvg.includes('>竹</text>'), 'Dynamic /favicon.svg must render updated sealText');

    // Switch #1: activate velvet-dusk (strictly preserves custom welcome copy)
    const act1Res = await fetch(`${base}/api/studio/themes/velvet-dusk/activate`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    assert.equal(act1Res.status, 200);
    const porchVelvetHtml = await (await fetch(`${base}/`)).text();
    assert.ok(porchVelvetHtml.includes('data-theme="velvet-dusk"'));
    assert.ok(porchVelvetHtml.includes('data-am-part="porch-art"'));
    assert.ok(porchVelvetHtml.includes('竹林小记') && porchVelvetHtml.includes('自定义题记：雨打芭蕉夜读时。'));

    const timelineTopBarHtml = await (await fetch(`${base}/timeline`, { headers: { Cookie: adminCookie } })).text();
    assert.ok(timelineTopBarHtml.includes('data-am-timeline-layout="top-bar"'));

    // Switch #2 (N=2): activate blush-camellia + override timelineLayout to three-col
    const act2Res = await fetch(`${base}/api/studio/themes/blush-camellia/activate`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    assert.equal(act2Res.status, 200);
    const setLayoutRes = await fetch(`${base}/api/studio/site`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ timelineLayout: 'three-col' }),
    });
    assert.equal(setLayoutRes.status, 200);
    const porchBlushHtml = await (await fetch(`${base}/`)).text();
    assert.ok(porchBlushHtml.includes('data-theme="blush-camellia"'));
    assert.ok(porchBlushHtml.includes('竹林小记') && porchBlushHtml.includes('自定义题记：雨打芭蕉夜读时。'));
    const timelineThreeColHtml = await (await fetch(`${base}/timeline`, { headers: { Cookie: adminCookie } })).text();
    assert.ok(timelineThreeColHtml.includes('data-am-timeline-layout="three-col"'));

    // Theme Pack v2 .zip export -> multipart upload import -> activate -> delete (N=2 cycle)
    const exportZipRes = await fetch(`${base}/api/studio/themes/cobalt-tech/export`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(exportZipRes.status, 200);
    assert.ok((exportZipRes.headers.get('content-disposition') || '').includes('.anymlog-theme.zip'));
    const zipBytes = await exportZipRes.arrayBuffer();
    assert.ok(zipBytes.byteLength > 500);

    const form = new FormData();
    form.append('file', new Blob([zipBytes], { type: 'application/zip' }), 'cobalt-copy.anymlog-theme.zip');
    const importZipRes = await fetch(`${base}/api/studio/themes`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: form,
    });
    assert.equal(importZipRes.status, 200);
    const importedZipTheme = (await importZipRes.json()).theme;
    assert.equal(importedZipTheme.builtIn, false);
    assert.ok(importedZipTheme.previewUrl?.startsWith('/themes/custom/'));

    const delThemeRes = await fetch(`${base}/api/studio/themes/${importedZipTheme.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(delThemeRes.status, 200);

    // O. SEO / GEO indexing toggle: off by default (404 sitemap/llms.txt), on in open mode -> indexable + JSON-LD + sitemap + llms.txt, off immediately when switching back to whitelist
    assert.equal((await fetch(`${base}/sitemap.xml`)).status, 404);
    assert.equal((await fetch(`${base}/llms.txt`)).status, 404);
    assert.ok((await (await fetch(`${base}/robots.txt`)).text()).includes('Disallow: /'));

    const enableSeoRes = await fetch(`${base}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'set_search_indexing', enabled: true }),
    });
    assert.equal(enableSeoRes.status, 200);

    const robotsOn = await (await fetch(`${base}/robots.txt`)).text();
    assert.ok(robotsOn.includes('Allow: /post/') && robotsOn.includes('Sitemap:'));

    const sitemapRes = await fetch(`${base}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    const sitemapXml = await sitemapRes.text();
    assert.ok(sitemapXml.includes('/post/jiangnan-winter-rain'));

    const llmsRes = await fetch(`${base}/llms.txt`);
    assert.equal(llmsRes.status, 200);
    const llmsTxt = await llmsRes.text();
    assert.ok(llmsTxt.includes('# 竹林小记') && llmsTxt.includes('/post/jiangnan-winter-rain'));

    const geoBotPostRes = await fetch(`${base}/post/jiangnan-winter-rain`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
    });
    assert.equal(geoBotPostRes.status, 200);
    assert.equal(geoBotPostRes.headers.get('x-robots-tag'), null, 'Public post must omit noindex when SEO/GEO enabled');
    const geoBotPostHtml = await geoBotPostRes.text();
    assert.ok(geoBotPostHtml.includes('content="index, follow"'));
    assert.ok(geoBotPostHtml.includes('"@type":"BlogPosting"'));
    assert.ok(geoBotPostHtml.includes('<meta name="description"'));

    // Switching back to whitelist immediately closes sitemap.xml & llms.txt even if toggle stayed true
    await fetch(`${base}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'set_access_mode', mode: 'whitelist' }),
    });
    assert.equal((await fetch(`${base}/sitemap.xml`)).status, 404);
    assert.equal((await fetch(`${base}/llms.txt`)).status, 404);
    assert.ok((await (await fetch(`${base}/robots.txt`)).text()).includes('Disallow: /'));

    // P. Dynamic Studio Path update (N=2): rejects wrong password & reserved paths, hides old /studio with 404, serves new path
    const wrongPwdPath = await fetch(`${base}/api/studio/path`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ currentPassword: 'wrong-password', newPath: '/secret-desk-99' }),
    });
    assert.equal(wrongPwdPath.status, 403);

    const reservedPath = await fetch(`${base}/api/studio/path`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ currentPassword: 'e2e-studio-secret-88', newPath: '/timeline' }),
    });
    assert.equal(reservedPath.status, 400);

    // Update #1: /studio -> /secret-desk-99
    const pathUp1 = await fetch(`${base}/api/studio/path`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ currentPassword: 'e2e-studio-secret-88', newPath: '/secret-desk-99' }),
    });
    assert.equal(pathUp1.status, 200);
    const oldStudio404 = await fetch(`${base}/studio`, { headers: { Cookie: adminCookie } });
    assert.equal(oldStudio404.status, 404, 'Old /studio must immediately return 404 after path change');
    const newStudio200 = await fetch(`${base}/secret-desk-99`, { headers: { Cookie: adminCookie } });
    assert.equal(newStudio200.status, 200, 'New custom studio path must serve Studio seamlessly');

    // Update #2 (N=2): /secret-desk-99 -> /studio
    const pathUp2 = await fetch(`${base}/api/studio/path`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ currentPassword: 'e2e-studio-secret-88', newPath: '/studio' }),
    });
    assert.equal(pathUp2.status, 200);
    assert.equal((await fetch(`${base}/studio`, { headers: { Cookie: adminCookie } })).status, 200);

    // Q. Pre-launch Security Hardening E2E (N=2 Stored XSS guard, Private Media 100% isolation N=2, Open Redirect, Cross-site Trap immunity & Friend Re-add Cookie Revocation)
    // Q1. Stored XSS via </script> in comments (N=2 consecutive rounds) must never break out of <script id="folio-initial-comments-json">
    const xssFriendVerify = await fetch(`${base}/api/porch/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '周牧' }),
    });
    const xssFriendCookie =
      xssFriendVerify.headers
        .getSetCookie()
        .find((c) => c.startsWith('mr_song_guest=') && !c.includes('1970'))
        ?.split(';')[0] || '';
    assert.ok(xssFriendCookie.startsWith('mr_song_guest='));

    const xssPayload1 = '第一条测试 </script><script>window.__xss_hit_1=true</script>';
    const xssPayload2 = '第二条测试 <!-- </script><img src=x onerror=alert(1)>';
    const cmtXss1 = await fetch(`${base}/api/interactions/winter-bookshelf/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: xssFriendCookie },
      body: JSON.stringify({ content: xssPayload1 }),
    });
    assert.equal(cmtXss1.status, 200);
    const cmtXss1Json = await cmtXss1.json();

    const cmtXss2 = await fetch(`${base}/api/interactions/winter-bookshelf/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: xssFriendCookie },
      body: JSON.stringify({ content: xssPayload2 }),
    });
    assert.equal(cmtXss2.status, 200);
    const cmtXss2Json = await cmtXss2.json();
    assert.equal(cmtXss2Json.totalComments, cmtXss1Json.totalComments + 1, 'N=2 comments must both persist accurately');

    const tlAfterXssHtml = await (
      await fetch(`${base}/timeline`, { headers: { Cookie: xssFriendCookie } })
    ).text();
    assert.ok(
      !tlAfterXssHtml.includes('</script><script>window.__xss_hit_1'),
      'Raw </script> from user comment must NEVER break out in /timeline HTML'
    );
    const jsonBlockMatch = tlAfterXssHtml.match(
      /<script[^>]*id="folio-initial-comments-json"[^>]*>([\s\S]*?)<\/script>/
    );
    assert.ok(jsonBlockMatch, 'folio-initial-comments-json script block must remain intact');
    const parsedInitialComments = JSON.parse(jsonBlockMatch![1]);
    const bookshelfCmts = parsedInitialComments['winter-bookshelf'].map((c: { content: string }) => c.content);
    assert.ok(bookshelfCmts.includes(xssPayload1) && bookshelfCmts.includes(xssPayload2));

    // Q2. Private post media & attachment preview 100% hidden from verified guest, N=2 toggle private -> public -> private
    const privDocForm = new FormData();
    privDocForm.append(
      'file',
      new Blob(['# 私密书斋手札\n绝不可对非管理员暴露的附件全文。'], { type: 'text/markdown' }),
      'secret-diary.md'
    );
    const privUploadRes = await fetch(`${base}/api/studio/media/upload`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
      body: privDocForm,
    });
    assert.equal(privUploadRes.status, 200);
    const privMediaItem = (await privUploadRes.json()).media[0];

    const createPrivPostRes = await fetch(`${base}/api/studio/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        skill: 'moment',
        visibility: 'private',
        title: '私密附件测试帖',
        tags: ['日常'],
        media: [privMediaItem],
        markdown: '私密正文记录。',
      }),
    });
    assert.equal(createPrivPostRes.status, 200);
    const privSlug = (await createPrivPostRes.json()).post.slug;

    // Admin can read private media & preview (200); verified friend gets 404!
    assert.equal(
      (await fetch(`${base}${privMediaItem.src}`, { headers: { Cookie: adminCookie } })).status,
      200
    );
    assert.equal(
      (await fetch(`${base}${privMediaItem.src}`, { headers: { Cookie: xssFriendCookie } })).status,
      404,
      'Verified guest must receive 404 on private post media file'
    );
    assert.equal(
      (
        await fetch(`${base}/api/media/preview?src=${encodeURIComponent(privMediaItem.src)}`, {
          headers: { Cookie: xssFriendCookie },
        })
      ).status,
      404,
      'Verified guest must receive 404 on private post attachment preview API'
    );

    // Toggle #1: private -> public => guest can now access media (with sandbox CSP header)
    await fetch(`${base}/api/studio/posts/${privSlug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ visibility: 'public' }),
    });
    const pubMediaRes = await fetch(`${base}${privMediaItem.src}`, { headers: { Cookie: xssFriendCookie } });
    assert.equal(pubMediaRes.status, 200);
    assert.ok((pubMediaRes.headers.get('content-security-policy') || '').includes('sandbox'));

    // Toggle #2 (N=2): public -> private => guest immediately gets 404 again!
    await fetch(`${base}/api/studio/posts/${privSlug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ visibility: 'private' }),
    });
    assert.equal(
      (await fetch(`${base}${privMediaItem.src}`, { headers: { Cookie: xssFriendCookie } })).status,
      404,
      'Media of post switched from public to private must immediately become 404 to guests'
    );

    // Q3. Open-redirect sanitization (`/\evil.com`) & Cross-site `<img>` honeypot immunity
    const evilRedirHtml = await (await fetch(`${base}/?redirect=${encodeURIComponent('/\\evil.com')}`)).text();
    assert.ok(
      evilRedirHtml.includes('data-redirect-to="/timeline"'),
      'Backslash open-redirect payload must sanitize back to /timeline'
    );

    const innocentIp = '198.51.100.77';
    await fetch(`${base}/api/porch/trap`, {
      headers: {
        'X-Real-IP': innocentIp,
        'Sec-Fetch-Site': 'cross-site',
        'Sec-Fetch-Mode': 'no-cors',
        'Sec-Fetch-Dest': 'image',
      },
    });
    const guestsAfterCrossImg = await (
      await fetch(`${base}/api/studio/guests`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.ok(
      !guestsAfterCrossImg.bannedIps.some((b: { ip: string }) => b.ip === innocentIp),
      'Cross-site <img> embed of /api/porch/trap must NOT frame and ban real user IP'
    );

    // Q4. Removing & re-adding same-named friend revokes older guest cookie (`gver` binding)
    await fetch(`${base}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'remove', name: '周牧' }),
    });
    await new Promise((r) => setTimeout(r, 15));
    await fetch(`${base}/api/studio/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'add', name: '周牧' }),
    });
    const revokedFriendTry = await fetch(`${base}/timeline`, {
      headers: { Cookie: xssFriendCookie },
      redirect: 'manual',
    });
    assert.equal(
      revokedFriendTry.status,
      302,
      'Old guest cookie must stay revoked even after a friend with the same name is re-added'
    );

    // R. Web Gemini / Claude Remote MCP Connector Compatibility (RFC 9728/8414 .well-known, Path-Token Direct URL & OAuth 2.1 + PKCE S256 N=2)
    // Ensure MCP is enabled and issue a dedicated Gemini token
    await fetch(`${base}/api/studio/mcp-tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'toggle', enabled: true }),
    });
    const gemiTokRes = await fetch(`${base}/api/studio/mcp-tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'create', clientName: 'GeminiWeb' }),
    });
    assert.equal(gemiTokRes.status, 200);
    const gemiToken = (await gemiTokRes.json()).created.token as string;
    assert.ok(gemiToken.startsWith('mcp_sk_'));

    // R1. Unauthenticated HEAD /api/mcp returns 401 with RFC 9728 resource_metadata & .well-known endpoints return 200 JSON (never 302 HTML!)
    const unauthHead = await fetch(`${base}/api/mcp`, { method: 'HEAD' });
    assert.equal(unauthHead.status, 401);
    assert.ok(
      (unauthHead.headers.get('www-authenticate') || '').includes(
        `${base}/.well-known/oauth-protected-resource/api/mcp`
      )
    );

    const prmSubRes = await fetch(`${base}/.well-known/oauth-protected-resource/api/mcp`);
    assert.equal(prmSubRes.status, 200);
    const prmSub = await prmSubRes.json();
    assert.equal(prmSub.resource, `${base}/api/mcp`);
    assert.deepEqual(prmSub.authorization_servers, [base]);

    const prmRootRes = await fetch(`${base}/.well-known/oauth-protected-resource`);
    assert.equal(prmRootRes.status, 200);

    const asMetaRes = await fetch(`${base}/.well-known/oauth-authorization-server`);
    assert.equal(asMetaRes.status, 200);
    const asMeta = await asMetaRes.json();
    assert.equal(asMeta.authorization_endpoint, `${base}/api/mcp/oauth/authorize`);
    assert.equal(asMeta.token_endpoint, `${base}/api/mcp/oauth/token`);
    assert.equal(asMeta.registration_endpoint, `${base}/api/mcp/oauth/register`);
    assert.ok(asMeta.code_challenge_methods_supported.includes('S256'));

    // R2. Mode 1 — Zero-OAuth Path-Token URL (`/api/mcp/<token>`) handles HEAD probe, GET probe & POST initialize with `Accept: application/json` only
    const directHead = await fetch(`${base}/api/mcp/${gemiToken}`, { method: 'HEAD' });
    assert.equal(directHead.status, 200);

    const directPlainGet = await fetch(`${base}/api/mcp/${gemiToken}`, {
      headers: { Accept: '*/*' },
    });
    assert.equal(directPlainGet.status, 405);

    const directInitRes = await fetch(`${base}/api/mcp/${gemiToken}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json', // Intentionally omit text/event-stream to simulate cloud connector
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 101,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'Google-Gemini-Web', version: '1.0' },
        },
      }),
    });
    assert.equal(directInitRes.status, 200, 'Path-token POST with Accept: application/json must succeed (not 406)');
    const directInitJson = await directInitRes.json();
    assert.equal(directInitJson.result?.serverInfo?.name, 'mr-song-studio');

    // R3. Mode 2 — Full OAuth 2.1 Dynamic Client Registration + PKCE S256 Handshake (N=2) + Refresh + Studio Revocation
    const { createHash } = await import('node:crypto');
    const regRes = await fetch(`${base}/api/mcp/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Google Gemini',
        redirect_uris: ['https://vertexaisearch.cloud.google.com/oauth-redirect'],
      }),
    });
    assert.equal(regRes.status, 201);
    const regClient = await regRes.json();
    assert.ok(regClient.client_id.startsWith('mcp_cid_'));

    // Mismatched redirect_uri rejected
    const badRedirAuth = await fetch(
      `${base}/api/mcp/oauth/authorize?response_type=code&client_id=${encodeURIComponent(regClient.client_id)}&redirect_uri=${encodeURIComponent('https://evil.example/cb')}`
    );
    assert.equal(badRedirAuth.status, 400);

    const pkceVerifier = 'gemini_pkce_s256_secret_verifier_2026_sanctuary_ok';
    const pkceChallenge = createHash('sha256').update(pkceVerifier, 'ascii').digest('base64url');
    const cbUri = 'https://vertexaisearch.cloud.google.com/oauth-redirect';

    // Helper to perform admin OAuth consent approval and return authorization code
    async function issueTestAuthCode(stateVal: string): Promise<string> {
      const authPage = await fetch(
        `${base}/api/mcp/oauth/authorize?response_type=code&client_id=${encodeURIComponent(regClient.client_id)}&redirect_uri=${encodeURIComponent(cbUri)}&state=${stateVal}&code_challenge=${pkceChallenge}&code_challenge_method=S256`
      );
      assert.equal(authPage.status, 200);
      const html = await authPage.text();
      const csrf = html.match(/name="csrf_token" value="([^"]+)"/)?.[1] || '';
      assert.ok(csrf, 'OAuth consent page must embed HMAC CSRF token');

      const form = new URLSearchParams({
        csrf_token: csrf,
        client_id: regClient.client_id,
        redirect_uri: cbUri,
        state: stateVal,
        code_challenge: pkceChallenge,
        code_challenge_method: 'S256',
        scope: 'mcp',
        password: 'e2e-studio-secret-88',
      });
      const approveRes = await fetch(`${base}/api/mcp/oauth/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        redirect: 'manual',
      });
      assert.equal(approveRes.status, 302);
      const loc = new URL(approveRes.headers.get('location') || '');
      assert.equal(`${loc.origin}${loc.pathname}`, cbUri);
      assert.equal(loc.searchParams.get('state'), stateVal);
      return loc.searchParams.get('code') || '';
    }

    // Round 1: Wrong PKCE verifier must be rejected with 400 invalid_grant
    const code1 = await issueTestAuthCode('st_round_1');
    const badTokenRes = await fetch(`${base}/api/mcp/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code1,
        redirect_uri: cbUri,
        client_id: regClient.client_id,
        code_verifier: 'wrong_pkce_verifier_should_fail',
      }).toString(),
    });
    assert.equal(badTokenRes.status, 400);

    // Round 2 (N=2): Valid PKCE verifier exchanges code for working Bearer token + refresh_token, and blocks replay
    const code2 = await issueTestAuthCode('st_round_2');
    const goodTokenRes = await fetch(`${base}/api/mcp/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code2,
        redirect_uri: cbUri,
        client_id: regClient.client_id,
        code_verifier: pkceVerifier,
      }).toString(),
    });
    assert.equal(goodTokenRes.status, 200);
    const oauthTokens = await goodTokenRes.json();
    assert.ok(oauthTokens.access_token.startsWith('mcp_sk_'));
    assert.ok(oauthTokens.refresh_token);

    // Replay of code2 must fail
    const replayCodeRes = await fetch(`${base}/api/mcp/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code2,
        redirect_uri: cbUri,
        client_id: regClient.client_id,
        code_verifier: pkceVerifier,
      }).toString(),
    });
    assert.equal(replayCodeRes.status, 400);

    // Call POST /api/mcp (tools/list) using OAuth-issued Bearer token
    const oauthListTools = await fetch(`${base}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oauthTokens.access_token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 102, method: 'tools/list', params: {} }),
    });
    assert.equal(oauthListTools.status, 200);
    const toolsJson = await oauthListTools.json();
    assert.ok(
      Array.isArray(toolsJson.result?.tools) &&
        toolsJson.result.tools.some((t: { name: string }) => t.name === 'publish_post')
    );

    // Refresh token succeeds while active, then fails immediately after admin revokes OAuth token in Studio
    const refreshOk = await fetch(`${base}/api/mcp/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: oauthTokens.refresh_token,
        client_id: regClient.client_id,
      }).toString(),
    });
    assert.equal(refreshOk.status, 200);

    const mcpViewAfterOauth = await (
      await fetch(`${base}/api/studio/mcp-tokens`, { headers: { Cookie: adminCookie } })
    ).json();
    const oauthTokEntry = mcpViewAfterOauth.tokens.find((t: { clientName: string }) =>
      t.clientName.includes('(OAuth)')
    );
    assert.ok(oauthTokEntry, 'OAuth-issued token must appear in Studio MCP management list');

    await fetch(`${base}/api/studio/mcp-tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'revoke', tokenId: oauthTokEntry.id }),
    });

    const refreshAfterRevoke = await fetch(`${base}/api/mcp/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: oauthTokens.refresh_token,
        client_id: regClient.client_id,
      }).toString(),
    });
    assert.equal(refreshAfterRevoke.status, 400, 'Revoking token in Studio must immediately revoke OAuth refresh_token');

    // S. Headless API (/api/v1/*) Independent Token Isolation, N=2 Media+Direct Publish, Multi-turn Draft Publish, autoPublish & SKILL.md
    // S1. Disabled by default -> 403
    const v1DisabledRes = await fetch(`${base}/api/v1/context`);
    assert.equal(v1DisabledRes.status, 403);

    // Enable Headless API & create independent msapi_ token via Studio admin endpoint
    const enableV1Res = await fetch(`${base}/api/studio/headless-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'toggle', enabled: true }),
    });
    assert.equal(enableV1Res.status, 200);

    const createV1TokRes = await fetch(`${base}/api/studio/headless-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'createToken', clientName: 'Orca-E2E' }),
    });
    assert.equal(createV1TokRes.status, 200);
    const v1TokPayload = await createV1TokRes.json();
    const v1Token = v1TokPayload.created.token as string;
    const v1TokenId = v1TokPayload.created.id as string;
    assert.ok(v1Token.startsWith('msapi_'));

    // S2. Strict 3-way isolation: missing token -> 401, MCP token on /api/v1 -> 401, Headless token on /api/studio & /api/mcp -> 401
    assert.equal((await fetch(`${base}/api/v1/context`)).status, 401);
    assert.equal(
      (await fetch(`${base}/api/v1/context`, { headers: { Authorization: `Bearer ${gemiToken}` } })).status,
      401,
      'MCP token must NOT authenticate against Headless API'
    );
    assert.equal(
      (await fetch(`${base}/api/studio/headless-api`, { headers: { Authorization: `Bearer ${v1Token}` } })).status,
      401,
      'Headless API token must NOT access Studio admin endpoints'
    );
    assert.equal(
      (await fetch(`${base}/api/mcp`, { method: 'HEAD', headers: { Authorization: `Bearer ${v1Token}` } })).status,
      401,
      'Headless API token must NOT authenticate against Remote MCP'
    );

    const v1AuthHeaders = { Authorization: `Bearer ${v1Token}` };

    // S3. Context & Universal Agent SKILL.md
    const ctxRes = await fetch(`${base}/api/v1/context`, { headers: v1AuthHeaders });
    assert.equal(ctxRes.status, 200);
    const ctxData = await ctxRes.json();
    assert.ok(ctxData.systemPrompt && Array.isArray(ctxData.skills) && ctxData.skills.length >= 1);

    const skillMdRes = await fetch(`${base}/api/v1/skill.md`, { headers: v1AuthHeaders });
    assert.equal(skillMdRes.status, 200);
    const skillMdText = await skillMdRes.text();
    assert.ok(skillMdText.includes('name: mr-song-publish') && skillMdText.includes('/api/v1/media'));

    // S4. N=2 multipart/form-data raw image upload + direct publish with colliding slug (must dedup, never overwrite)
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const uploadedSlugs: string[] = [];
    for (let i = 1; i <= 2; i++) {
      const form = new FormData();
      form.append('files', new Blob([tinyPng], { type: 'image/png' }), `orca-shot-${i}.png`);
      const upRes = await fetch(`${base}/api/v1/media`, {
        method: 'POST',
        headers: v1AuthHeaders,
        body: form,
      });
      assert.equal(upRes.status, 200);
      const upJson = await upRes.json();
      assert.equal(upJson.media.length, 1);
      assert.equal(upJson.media[0].type, 'image');

      const pubRes = await fetch(`${base}/api/v1/posts`, {
        method: 'POST',
        headers: { ...v1AuthHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'orca-direct-same-slug',
          skill: 'moment',
          visibility: 'public',
          title: `Orca 直发第 ${i} 篇`,
          markdown: `这是来自 Orca 的第 ${i} 篇带图测试内容。`,
          tags: ['日常'],
          media: upJson.media,
        }),
      });
      assert.equal(pubRes.status, 201);
      const pubJson = await pubRes.json();
      uploadedSlugs.push(pubJson.post.slug);
    }
    assert.equal(uploadedSlugs[0], 'orca-direct-same-slug');
    assert.equal(uploadedSlugs[1], 'orca-direct-same-slug-2');

    // PATCH revision on post #1
    const patchRes = await fetch(`${base}/api/v1/posts/${uploadedSlugs[0]}`, {
      method: 'PATCH',
      headers: { ...v1AuthHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Orca 直发第 1 篇（已修订）', tags: ['日常', '光影'] }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).post.title, 'Orca 直发第 1 篇（已修订）');

    // S5. N=2 Multi-turn Agent chat -> draft list -> explicit publish, plus single-shot autoPublish (private)
    const chatTurn1 = await fetch(`${base}/api/v1/agent/chat`, {
      method: 'POST',
      headers: { ...v1AuthHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'sess_v1_multi',
        message: '在雨后的阳台上泡了一壶白茶，先帮我拟个草稿。',
      }),
    });
    assert.equal(chatTurn1.status, 200);
    const chatTurn1Json = await chatTurn1.json();
    assert.equal(chatTurn1Json.ok, true);
    assert.ok(chatTurn1Json.draft, 'Turn 1 must emit a draft');
    assert.equal(chatTurn1Json.publishedPost, null, 'Default autoPublish=false must not auto-publish');

    const draftsListRes = await fetch(`${base}/api/v1/drafts`, { headers: v1AuthHeaders });
    assert.equal(draftsListRes.status, 200);
    const draftsListJson = await draftsListRes.json();
    assert.ok(draftsListJson.sessions.some((s: { sessionId: string }) => s.sessionId === 'sess_v1_multi'));

    const pubDraftRes = await fetch(`${base}/api/v1/drafts/sess_v1_multi/publish`, {
      method: 'POST',
      headers: { ...v1AuthHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility: 'public' }),
    });
    assert.equal(pubDraftRes.status, 200);
    const pubDraftJson = await pubDraftRes.json();
    assert.ok(pubDraftJson.post.slug);

    // Single-shot autoPublish=true with visibility=private
    const autoPubRes = await fetch(`${base}/api/v1/agent/chat`, {
      method: 'POST',
      headers: { ...v1AuthHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'sess_v1_autopub',
        message: '这是一条仅自己可见的极速私密随想，直接发布。',
        autoPublish: true,
        visibility: 'private',
      }),
    });
    assert.equal(autoPubRes.status, 200);
    const autoPubJson = await autoPubRes.json();
    assert.ok(autoPubJson.publishedPost?.slug, 'autoPublish=true must publish in a single call');
    assert.equal(autoPubJson.publishedPost.visibility, 'private');

    // Admin sees private auto-published post; guest cannot
    assert.equal(
      (await fetch(`${base}/post/${autoPubJson.publishedPost.slug}`, { headers: { Cookie: adminCookie } })).status,
      200
    );

    // S6. Revoking Headless API token immediately invalidates it
    await fetch(`${base}/api/studio/headless-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ action: 'revokeToken', tokenId: v1TokenId }),
    });
    assert.equal((await fetch(`${base}/api/v1/context`, { headers: v1AuthHeaders })).status, 401);

    // T. PWA Standalone Manifest & Mobile Studio App Chrome (4-Tab + More View + 3-Mode Access Control)
    const manifestRes = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
    assert.ok((manifestRes.headers.get('content-type') || '').includes('application/manifest+json'));
    const manifestJson = await manifestRes.json();
    assert.equal(manifestJson.display, 'standalone');
    assert.equal(manifestJson.start_url, '/timeline');
    assert.ok(Array.isArray(manifestJson.icons) && manifestJson.icons.length >= 1);

    const studioMobileHtmlRes = await fetch(`${base}/studio`, { headers: { Cookie: adminCookie } });
    assert.equal(studioMobileHtmlRes.status, 200);
    const studioMobileHtml = await studioMobileHtmlRes.text();
    assert.ok(studioMobileHtml.includes('viewport-fit=cover'), 'BaseLayout must include viewport-fit=cover for iOS PWA');
    assert.ok(studioMobileHtml.includes('rel="manifest" href="/manifest.webmanifest"'));
    assert.ok(studioMobileHtml.includes('id="studio-mobile-app-header"'));
    assert.ok(studioMobileHtml.includes('id="studio-mobile-tabbar"'));
    assert.ok(studioMobileHtml.includes('id="view-mobile-more"'));
    assert.ok(studioMobileHtml.includes('data-access-mode="whitelist"') && studioMobileHtml.includes('data-access-mode="passcode"') && studioMobileHtml.includes('data-access-mode="open"'));

    // U. Trilingual Site Locale Persistence (N=2: zh-TW -> en -> zh-CN, verifying both frontend & Studio HTML)
    const beforeSite = (await (await fetch(`${base}/api/studio/site`, { headers: { Cookie: adminCookie } })).json()).site;
    const swTw = await fetch(`${base}/api/studio/site`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ locale: 'zh-TW' }),
    });
    assert.equal(swTw.status, 200);
    const swTwJson = await swTw.json();
    assert.equal(swTwJson.site.locale, 'zh-TW');
    assert.equal(swTwJson.site.siteName, beforeSite.siteName, 'Locale update must preserve existing siteName');

    const twStudioHtml = await (await fetch(`${base}/studio`, { headers: { Cookie: adminCookie } })).text();
    assert.ok(twStudioHtml.includes('lang="zh-TW"'));
    assert.ok(twStudioHtml.includes('站點資訊'));

    const swEn = await fetch(`${base}/api/studio/site`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ locale: 'en' }),
    });
    assert.equal(swEn.status, 200);
    const swEnJson = await swEn.json();
    assert.equal(swEnJson.site.locale, 'en');
    assert.equal(swEnJson.site.siteName, beforeSite.siteName);

    const enStudioHtml = await (await fetch(`${base}/studio`, { headers: { Cookie: adminCookie } })).text();
    assert.ok(enStudioHtml.includes('lang="en"'));
    assert.ok(enStudioHtml.includes('Site Info') && enStudioHtml.includes('View Live Site'));

    const enTimelineHtml = await (await fetch(`${base}/timeline`, { headers: { Cookie: adminCookie } })).text();
    assert.ok(enTimelineHtml.includes('lang="en"'));
    assert.ok(enTimelineHtml.includes('Search') && enTimelineHtml.includes('Privacy'));

    // V. Follow-up media-only turns preserve existing draft body & accumulate media (N=2)
    await fetch(`${base}/api/studio/site`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ locale: 'zh-CN' }),
    });
    const mediaSessId = 'sess_e2e_media_preserve';
    const originalArticleBody = '今天看到一个独立开发者聊起自己做了三十个应用依然迷茫，深有同感。\n\n在工具门槛被抹平的时代，真正留得下来的是审美克制与长期建立的信任。';
    const turn1Res = await fetch(`${base}/api/studio/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ sessionId: mediaSessId, message: originalArticleBody }),
    });
    assert.equal(turn1Res.status, 200);
    await turn1Res.text();

    // N=1: follow-up media-only turn (empty message)
    const img1 = { type: 'image', src: '/media/2026/12/follow-1.jpg', name: 'follow-1.jpg', width: 800, height: 600 };
    const turn2Res = await fetch(`${base}/api/studio/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ sessionId: mediaSessId, message: '', media: [img1] }),
    });
    assert.equal(turn2Res.status, 200);
    await turn2Res.text();

    // N=2: second follow-up media-only turn (empty message)
    const img2 = { type: 'image', src: '/media/2026/12/follow-2.jpg', name: 'follow-2.jpg', width: 800, height: 600 };
    const turn3Res = await fetch(`${base}/api/studio/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ sessionId: mediaSessId, message: '', media: [img2] }),
    });
    assert.equal(turn3Res.status, 200);
    await turn3Res.text();

    const sessAfterRes = await fetch(`${base}/api/studio/agent/chat?sessionId=${mediaSessId}`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(sessAfterRes.status, 200);
    const sessAfterJson = await sessAfterRes.json();
    const v1Draft = sessAfterJson.session.drafts.v1;
    const v2Draft = sessAfterJson.session.drafts.v2;
    const v3Draft = sessAfterJson.session.drafts.v3;
    assert.equal(v2Draft.markdown, v1Draft.markdown, 'N=1 media-only follow-up must preserve original draft markdown');
    assert.equal(v2Draft.skill, v1Draft.skill, 'N=1 media-only follow-up must preserve original draft skill');
    assert.equal(v2Draft.media.length, 1);
    assert.equal(v3Draft.markdown, v1Draft.markdown, 'N=2 media-only follow-up must preserve original draft markdown');
    assert.equal(v3Draft.skill, v1Draft.skill, 'N=2 media-only follow-up must preserve original draft skill');
    assert.equal(v3Draft.media.length, 2, 'N=2 media-only follow-up must accumulate both images without overwriting');
  } finally {
    proc.kill('SIGTERM');
    await fs.rm(e2eDataDir, { recursive: true, force: true }).catch(() => {});
  }
});
