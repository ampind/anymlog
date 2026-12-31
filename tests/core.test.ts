import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

// Isolate test data directory before importing storage modules
const tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mrsong-test-'));
process.env.DATA_DIR = tmpDataDir;
process.env.DISABLE_FS_WATCH = '1';
process.env.MASTER_KEY = 'test-master-secret-key-32bytes-minimum-2026';
process.env.INITIAL_ADMIN_PASSWORD = 'test-admin-password-2026';

const { indexEngine } = await import('../src/lib/storage/index-engine');
const { toggleReaction, addComment } = await import('../src/lib/storage/interactions-repo');
const {
  findWhitelistedFriend,
  getGuestsData,
  recordGuestKnock,
  approveGuestKnock,
  banGuestIp,
  unbanGuestIp,
  isGuestIpBanned,
  ignoreAllGuestKnocks,
  removeGuestFromWhitelist,
  saveLLMSettings,
  getLLMSettingsDecrypted,
  getLLMSettingsPublic,
  getMcpAdminView,
  verifyMcpBearerToken,
  verifyAdminPassword,
} = await import('../src/lib/storage/config-repo');
const { resolveIpRegion } = await import('../src/lib/auth/ip-geo');
const { getClientIp } = await import('../src/lib/auth/rate-limit');
const { saveSkillMarkdown } = await import('../src/lib/storage/skills-repo');
const { handleMcpHttpRequest } = await import('../src/lib/mcp/server');

test('1. Seed initialization creates 6 canonical posts (5 public + 1 private), 6 skills, guests & MCP tokens', async () => {
  await indexEngine.ensureReady();
  const publicPosts = await indexEngine.getAllPostsHydrated({ includePrivate: false });
  const adminPosts = await indexEngine.getAllPostsHydrated({ includePrivate: true });
  const skills = await indexEngine.getSkills();
  const tags = await indexEngine.getActiveTags();
  const months = await indexEngine.getMonthArchives();

  assert.equal(publicPosts.length, 5, 'Public guest view must exclude the 1 private seed post');
  assert.equal(adminPosts.length, 6, 'Admin view must include all 6 seed posts');
  assert.equal(
    await indexEngine.getPostBySlugHydrated('north-window-frost', { includePrivate: false }),
    null,
    'Private post must be completely invisible to non-admin queries'
  );
  assert.ok(
    await indexEngine.getPostBySlugHydrated('north-window-frost', { includePrivate: true }),
    'Private post must be accessible to admin'
  );
  assert.equal(skills.length, 6, 'Should seed 6 default SKILL.md definitions');
  assert.ok(tags.length >= 5, 'Should compute active tags sorted by latest update');
  assert.deepEqual(
    months.map((m) => m.yearMonth),
    ['2026-12', '2026-11'],
    'Should compute reverse-chronological non-empty month archives'
  );
});

test('2. Concurrent reactions are strictly mutually exclusive & atomic (zero lost updates)', async () => {
  const slug = 'winter-bookshelf';
  // Toggle like for '老王' -> added to likes
  const r1 = await toggleReaction(slug, '老王', 'like');
  assert.equal(r1.viewerReaction, 'like');

  // Toggle dislike for '老王' -> must remove from likes and add to dislikes
  const r2 = await toggleReaction(slug, '老王', 'dislike');
  assert.equal(r2.viewerReaction, 'dislike');
  assert.equal(r2.likesCount, r1.likesCount - 1);

  // Fire 10 concurrent comments on the same JSON file to verify KeyedMutex + atomicWrite
  await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      addComment(slug, { author: `老友${idx}`, content: `并发闲话测试 ${idx}` })
    )
  );
  await indexEngine.rebuildAll();
  const updated = await indexEngine.getPostBySlugHydrated(slug);
  assert.equal(updated?.interaction.comments.length, 2 + 10, 'All 10 concurrent comments must persist');
});

test('3. Guest whitelist, offline ip2region lookup, knock dedup/cap & IP ban lifecycle', async () => {
  assert.equal(await findWhitelistedFriend('周牧'), '周牧');
  assert.equal(await findWhitelistedFriend('  alex  '), 'Alex');
  assert.equal(await findWhitelistedFriend('陌生人甲'), null);

  // Verify offline ip2region geolocation & anti-spoofing IP extraction
  const hzRegion = await resolveIpRegion('115.236.48.12');
  const shRegion = await resolveIpRegion('101.86.114.95');
  const lanRegion = await resolveIpRegion('127.0.0.1');
  assert.ok(hzRegion.includes('浙江'), `Expected Zhejiang region, got ${hzRegion}`);
  assert.ok(shRegion.includes('上海'), `Expected Shanghai region, got ${shRegion}`);
  assert.equal(lanRegion, '本地内网');

  const spoofReq = new Request('https://blog.example.com/api/porch/knock', {
    headers: {
      'x-forwarded-for': '1.2.3.4, 115.236.48.12',
      'x-real-ip': '115.236.48.12',
    },
  });
  assert.equal(getClientIp(spoofReq), '115.236.48.12', 'Must ignore forged XFF prefix');

  // Same-name knock merges count instead of adding duplicate rows
  await recordGuestKnock('新朋友子明', { ip: '115.236.48.12', region: hzRegion });
  await recordGuestKnock('新朋友子明', { ip: '115.236.48.12', region: hzRegion });
  let gData = await getGuestsData();
  const ziming = gData.pendingKnocks.find((k) => k.name === '新朋友子明');
  assert.equal(ziming?.count, 2);
  assert.equal(ziming?.ip, '115.236.48.12');

  await approveGuestKnock('新朋友子明');
  assert.equal(await findWhitelistedFriend('新朋友子明'), '新朋友子明');
  await removeGuestFromWhitelist('新朋友子明');
  assert.equal(await findWhitelistedFriend('新朋友子明'), null);

  // Single IP cannot flood pending queue beyond 2 distinct entries
  await recordGuestKnock('测试访客A', { ip: '203.0.113.9', region: '测试地域' });
  await recordGuestKnock('测试访客B', { ip: '203.0.113.9', region: '测试地域' });
  await recordGuestKnock('测试访客C', { ip: '203.0.113.9', region: '测试地域' });
  gData = await getGuestsData();
  const sameIpRows = gData.pendingKnocks.filter((k) => k.ip === '203.0.113.9');
  assert.equal(sameIpRows.length, 2, 'Per-IP pending queue cap must hold at max 2');

  // Banning IP removes all pending knocks from that IP and flags IP as banned
  await banGuestIp({ ip: '203.0.113.9' });
  assert.equal(await isGuestIpBanned('203.0.113.9'), true);
  gData = await getGuestsData();
  assert.equal(gData.pendingKnocks.filter((k) => k.ip === '203.0.113.9').length, 0);

  await unbanGuestIp('203.0.113.9');
  assert.equal(await isGuestIpBanned('203.0.113.9'), false);

  await ignoreAllGuestKnocks();
  gData = await getGuestsData();
  assert.equal(gData.pendingKnocks.length, 0, 'ignoreAllGuestKnocks must clear pending queue');
});

test('4. AES-256-GCM encrypted LLM config & scrypt admin password verification', async () => {
  const authOk = await verifyAdminPassword('test-admin-password-2026');
  assert.equal(authOk.ok, true);
  const authBad = await verifyAdminPassword('wrong-password');
  assert.equal(authBad.ok, false);

  await saveLLMSettings({
    provider: 'minimax_cn',
    baseUrl: 'https://api.minimaxi.com/v1',
    apiKey: 'sk-real-secret-minimax-998877',
    modelName: 'MiniMax-M3.1-Flash',
    contextLength: '1024K',
    webSearch: {
      enabled: true,
      provider: '博查 Bocha',
      apiKey: 'bocha-secret-key-112233',
    },
  });

  // Save a second provider independently — must NOT overwrite minimax_cn's key or contextLength!
  await saveLLMSettings({
    provider: 'custom_anthropic',
    baseUrl: 'https://api.minimaxi.com/anthropic',
    apiKey: 'sk-real-secret-custom-anth-554433',
    modelName: 'MiniMax-M3.1-Flash',
    contextLength: '256K',
  });

  const pub = await getLLMSettingsPublic();
  assert.equal(pub.provider, 'custom_anthropic');
  assert.equal(pub.contextLength, '256K');
  assert.ok(!JSON.stringify(pub).includes('sk-real-secret-minimax-998877'), 'Public view must mask key');
  assert.ok(!JSON.stringify(pub).includes('sk-real-secret-custom-anth-554433'), 'Public view must mask key');
  assert.ok(pub.maskedApiKey.includes('••••'));
  assert.equal(pub.providerProfiles.minimax_cn.hasApiKey, true);
  assert.equal(pub.providerProfiles.minimax_cn.contextLength, '1024K');
  assert.equal(pub.providerProfiles.custom_anthropic.hasApiKey, true);
  assert.equal(pub.providerProfiles.custom_anthropic.contextLength, '256K');

  const dec = await getLLMSettingsDecrypted();
  assert.equal(dec.apiKey, 'sk-real-secret-custom-anth-554433');
  assert.equal(dec.providerApiKeys.minimax_cn, 'sk-real-secret-minimax-998877');
  assert.equal(dec.providerApiKeys.custom_anthropic, 'sk-real-secret-custom-anth-554433');
  assert.equal(dec.webSearchApiKey, 'bocha-secret-key-112233');
});

test('5. Dynamic SKILL.md hot-sync & Remote MCP Streamable HTTP JSON-RPC roundtrip', async () => {
  await saveSkillMarkdown(`---
name: 茶事手记
slug: tea-log
subtitle: 左竖线茶笺
description: 记录冲泡水温与茶汤滋味
display:
  container: quote
  font: serif
  media: photo-grid
  fold: always-open
---

# 润色规约
- 记清茶名、器皿与水温。
`);
  await indexEngine.rebuildAll();

  const mcpAdmin = await getMcpAdminView();
  const agyToken = mcpAdmin.tokens.find((t) => t.clientName === 'Antigravity');
  assert.ok(agyToken?.plainToken, 'Antigravity starter MCP token must exist');

  const verified = await verifyMcpBearerToken(`Bearer ${agyToken!.plainToken}`);
  assert.equal(verified.valid, true);
  assert.equal(verified.clientName, 'Antigravity');

  // Invoke Remote MCP tools/call -> publish_post over standard HTTP Request
  const rpcReq = new Request('https://blog.example.com/api/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${agyToken!.plainToken}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'publish_post',
        arguments: {
          skill: 'tea-log',
          markdown: '午后试泡一泡老丛水仙，三水之后兰花香渐显。',
          tags: ['茶事', '日常'],
        },
      },
    }),
  });

  const rpcRes = await handleMcpHttpRequest(rpcReq, {
    clientName: 'Antigravity',
    tokenId: agyToken!.id,
    requestUrl: new URL('https://blog.example.com/api/mcp'),
  });
  assert.equal(rpcRes.status, 200);
  const rpcJson = await rpcRes.json();
  const toolText = rpcJson.result?.content?.[0]?.text || '';
  const parsedResult = JSON.parse(toolText);
  assert.equal(parsedResult.ok, true);

  // Confirm newly published MCP post is searchable in memory index immediately (0s latency)
  const searchHits = await indexEngine.searchPosts('老丛水仙');
  assert.equal(searchHits.length, 1);
  assert.equal(searchHits[0].skillDef.display.container, 'quote');

  await fs.rm(tmpDataDir, { recursive: true, force: true });
});

test('Attachment classification and server-side parsing (previewable vs download-only)', async () => {
  const { classifyUploadedFile, formatFileSize, parseAttachmentBuffer } = await import(
    '../src/lib/media/attachments.ts'
  );
  const JSZip = (await import('jszip')).default;

  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');

  // Previewable whitelist
  assert.equal(classifyUploadedFile('demo.ts', 'text/plain').previewable, true);
  assert.equal(classifyUploadedFile('demo.ts', 'text/plain').previewKind, 'code');
  assert.equal(classifyUploadedFile('notes.docx', '').previewKind, 'docx');
  assert.equal(classifyUploadedFile('book.pdf', 'application/pdf').previewKind, 'pdf');
  assert.equal(classifyUploadedFile('table.csv', 'text/csv').previewKind, 'csv');

  // Download-only binary formats
  const pptxMeta = classifyUploadedFile('salon.pptx', '');
  assert.equal(pptxMeta.mediaType, 'file');
  assert.equal(pptxMeta.previewable, false);
  assert.equal(classifyUploadedFile('archive.zip', 'application/zip').previewable, false);

  // Parse .ts code lines
  const tsBuf = Buffer.from('export const pine = 1;\nexport const ink = 2;', 'utf8');
  const tsParsed = await parseAttachmentBuffer(tsBuf, classifyUploadedFile('pine.ts', 'text/plain'), 'inline');
  assert.equal(tsParsed.previewLines?.length, 2);
  assert.ok((tsParsed.agentSummary || '').includes('pine = 1'));

  // Parse .csv into safe HTML table
  const csvBuf = Buffer.from('名称,年份\n老丛水仙,2026\n', 'utf8');
  const csvParsed = await parseAttachmentBuffer(csvBuf, classifyUploadedFile('tea.csv', 'text/csv'), 'inline');
  assert.ok(csvParsed.previewHtml?.includes('<table class="attachment-csv-table">'));
  assert.ok(csvParsed.previewHtml?.includes('老丛水仙'));

  // Parse .pptx slide text for Agent while keeping frontend download-only
  const zip = new JSZip();
  zip.file(
    'ppt/slides/slide1.xml',
    '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>冬日书斋沙龙提纲</a:t></p:sld>'
  );
  const pptxBuf = await zip.generateAsync({ type: 'nodebuffer' });
  const pptxParsed = await parseAttachmentBuffer(pptxBuf, pptxMeta, 'inline');
  assert.ok((pptxParsed.agentSummary || '').includes('冬日书斋沙龙提纲'));
});

test('Draft session lifecycle: persistence, unpublished list filtering, publish receipt & delete', async () => {
  const {
    clearUnpublishedDraftSessions,
    deleteDraftSession,
    draftSessionExists,
    getDraftSession,
    listUnpublishedDraftSessions,
    markDraftSessionPublished,
    saveDraftSession,
    updateDraftVersionInSession,
  } = await import('../src/lib/storage/draft-sessions-repo.ts');

  const s1 = await getDraftSession('sess_alpha');
  s1.messages.push({
    id: 'm1',
    role: 'user',
    text: '秋雨后的杭州书斋随想',
    createdAt: new Date().toISOString(),
  });
  s1.drafts.v1 = {
    version: 'v1',
    skill: 'article',
    visibility: 'public',
    title: '秋雨书斋',
    tags: ['日常'],
    media: [],
    markdown: '旧正文内容',
    rawMarkdownFile: '---\nid: "1"\nslug: "autumn-study"\nskill: "article"\ntags:\n  - 日常\ntitle: 秋雨书斋\n---\n\n旧正文内容\n',
    createdAt: new Date().toISOString(),
  };
  s1.latestVersion = 'v1';
  await saveDraftSession(s1);

  // 1) Structured inline edit syncs to rawMarkdownFile and persists to disk
  const editedInline = await updateDraftVersionInSession('sess_alpha', 'v1', {
    title: '秋雨后的杭州书斋',
    markdown: '手改后的纯净正文。',
    tags: ['日常', '读书'],
    visibility: 'private',
  });
  assert.ok(editedInline);
  assert.equal(editedInline!.title, '秋雨后的杭州书斋');
  assert.equal(editedInline!.visibility, 'private');
  assert.ok(editedInline!.rawMarkdownFile.includes('手改后的纯净正文。'));
  assert.ok(editedInline!.rawMarkdownFile.includes('visibility: private'));

  // 2) Raw .md source edit parses back into structured fields
  const editedRaw = await updateDraftVersionInSession('sess_alpha', 'v1', {
    rawMarkdownFile: editedInline!.rawMarkdownFile
      .replace('visibility: private', 'visibility: public')
      .replace('手改后的纯净正文。', '从源码 Tab 改回的正文。'),
  });
  assert.ok(editedRaw);
  assert.equal(editedRaw!.visibility, 'public');
  assert.equal(editedRaw!.markdown, '从源码 Tab 改回的正文。');

  const s2 = await getDraftSession('sess_beta');
  s2.messages.push({
    id: 'm2',
    role: 'user',
    text: '待发布的私密日记草稿',
    createdAt: new Date().toISOString(),
  });
  await saveDraftSession(s2);

  let list = await listUnpublishedDraftSessions(10);
  assert.equal(list.length, 2);

  // Mark sess_alpha as published: receipt appended & excluded from unpublished draft box
  const { session: pubSession, receiptMessage } = await markDraftSessionPublished('sess_alpha', {
    slug: 'autumn-study',
    url: '/post/autumn-study',
    visibility: 'public',
    publishedAt: new Date().toISOString(),
  });
  assert.ok(receiptMessage.text.includes('已发布'));
  assert.equal(pubSession.published?.slug, 'autumn-study');
  assert.equal(pubSession.messages.length, 2);

  list = await listUnpublishedDraftSessions(10);
  assert.equal(list.length, 1);
  assert.equal(list[0].sessionId, 'sess_beta');

  // Deleting published session removes it from disk
  assert.equal(await deleteDraftSession('sess_alpha'), true);
  assert.equal(await draftSessionExists('sess_alpha'), false);

  // Clear remaining unpublished sessions
  const removed = await clearUnpublishedDraftSessions();
  assert.equal(removed, 1);
  assert.equal((await listUnpublishedDraftSessions(10)).length, 0);

  await fs.rm(tmpDataDir, { recursive: true, force: true });
});

test('Related reading: bidirectional backlinks, verified slugs & strict private visibility isolation', async () => {
  const { createPostOnDisk } = await import('../src/lib/storage/posts-repo.ts');
  const { indexEngine } = await import('../src/lib/storage/index-engine.ts');

  const postA = await createPostOnDisk({
    slug: 'tea-wuyi',
    skill: 'moment',
    visibility: 'public',
    title: '午后试泡老丛水仙',
    excerpt: '武夷老丛水仙与旧茶器的记录',
    tags: ['茶事'],
    markdown: '午后试泡了一泡武夷老丛水仙，木质丛味很稳。',
  });
  const postPriv = await createPostOnDisk({
    slug: 'private-diary-tea',
    skill: 'moment',
    visibility: 'private',
    title: '私密茶室心绪',
    tags: ['茶事'],
    markdown: '仅自己可见的武夷茶室笔记。',
  });
  const postB = await createPostOnDisk({
    slug: 'autumn-study-tea',
    skill: 'article',
    visibility: 'public',
    title: '秋雨书斋与老丛茶器',
    excerpt: '秋雨后在书斋复盘武夷老丛水仙',
    tags: ['茶事', '日常'],
    related: [postA.slug, postPriv.slug],
    markdown: '秋雨过后又想起前日泡的那泡老丛水仙。',
  });
  await indexEngine.rebuildAll();

  // 1) Forward related: guest only sees public postA; admin sees both postA and private postPriv
  const guestRelB = await indexEngine.getRelatedPosts(postB.slug, { includePrivate: false });
  assert.deepEqual(guestRelB.map((p) => p.slug), [postA.slug]);
  const adminRelB = await indexEngine.getRelatedPosts(postB.slug, { includePrivate: true });
  assert.equal(adminRelB.length, 2);

  // 2) Reverse backlink: postA automatically surfaces postB without modifying postA's .md file
  const backlinksA = await indexEngine.getRelatedPosts(postA.slug, { includePrivate: false });
  assert.deepEqual(backlinksA.map((p) => p.slug), [postB.slug]);

  // 3) Verified slug guard drops hallucinated slugs & self references
  const verified = await indexEngine.verifyExistingSlugs(
    [postA.slug, 'non-existent-hallucination', postB.slug],
    postB.slug
  );
  assert.deepEqual(verified.kept, [postA.slug]);
  assert.deepEqual(verified.dropped, ['non-existent-hallucination', postB.slug]);

  // 4) Candidate pre-retrieval recalls relevant posts including private ones for Studio admin
  const candidates = await indexEngine.findCandidateRelatedPosts('武夷老丛水仙 茶事', ['茶事'], {
    excludeSlug: postB.slug,
  });
  assert.ok(candidates.some((p) => p.slug === postA.slug));
  assert.ok(candidates.some((p) => p.slug === postPriv.slug));

  await fs.rm(tmpDataDir, { recursive: true, force: true });
});

test('2-level comment threading: replying to level-2 stays under root & supports legacy replyTo', async () => {
  const { addComment, getPostInteraction } = await import('../src/lib/storage/interactions-repo.ts');
  const { groupCommentsIntoThreads } = await import('../src/lib/comment-threads.ts');

  const slug = 'thread-test-post';
  const r1 = await addComment(slug, { author: '周牧', content: '好茶！' });
  const r2 = await addComment(slug, { author: '林清', content: '同感。' });
  // Reply to root r1
  const sub1 = await addComment(slug, {
    author: '松先生',
    isAdmin: true,
    parentId: r1.comment.id,
    replyTo: '周牧',
    content: '随时来喝茶。',
  });
  // Reply to level-2 reply sub1 -> must flatten parentId back to r1.comment.id (no level 3!)
  const sub2 = await addComment(slug, {
    author: '周牧',
    parentId: sub1.comment.id,
    replyTo: '松先生',
    content: '周末就来！',
  });
  // Legacy reply without parentId (only replyTo: '林清')
  const legacySub = await addComment(slug, {
    author: '松先生',
    isAdmin: true,
    replyTo: '林清',
    content: '谢谢林清。',
  });

  assert.equal(sub2.comment.parentId, r1.comment.id);

  const interaction = await getPostInteraction(slug);
  const threads = groupCommentsIntoThreads(interaction.comments);
  assert.equal(threads.length, 2);
  assert.equal(threads[0].root.id, r1.comment.id);
  assert.deepEqual(
    threads[0].replies.map((c) => c.id),
    [sub1.comment.id, sub2.comment.id]
  );
  assert.equal(threads[1].root.id, r2.comment.id);
  assert.deepEqual(
    threads[1].replies.map((c) => c.id),
    [legacySub.comment.id]
  );

  await fs.rm(tmpDataDir, { recursive: true, force: true });
});

test('Access control modes: AES-256-GCM passcode rotation, version bump & anti-crawler challenge', async () => {
  const localDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mrsong-access-mode-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = localDir;

  try {
    const {
      DEFAULT_PASSCODE,
      getAccessControlAdminView,
      setAccessMode,
      updateAccessPasscode,
      verifyAccessPasscode,
    } = await import('../src/lib/storage/access-mode-repo');
    const {
      createOpenPassChallenge,
      detectBlockedCrawlerUa,
      verifyOpenPassChallenge,
    } = await import('../src/lib/auth/anti-crawler');
    const { hasLeadingZeroBits } = await import('../src/lib/auth/porch-guard');

    const initial = await getAccessControlAdminView();
    assert.equal(initial.mode, 'whitelist');
    assert.equal(initial.passcode, DEFAULT_PASSCODE);
    assert.equal(initial.passcodeVersion, 1);

    // Raw file on disk must encrypt passcode (never store plaintext)
    const rawDisk = await fs.readFile(path.join(localDir, 'config', 'access.enc.json'), 'utf-8');
    assert.ok(!rawDisk.includes(DEFAULT_PASSCODE), 'Passcode on disk must be AES-256-GCM encrypted');

    // Switch mode & rotate passcode -> increments passcodeVersion immediately
    const switched = await setAccessMode('passcode');
    assert.equal(switched.mode, 'passcode');

    const rotated = await updateAccessPasscode('春山茶事2027');
    assert.equal(rotated.passcode, '春山茶事2027');
    assert.equal(rotated.passcodeVersion, 2);

    const miss = await verifyAccessPasscode(DEFAULT_PASSCODE);
    assert.equal(miss.matched, false);
    const hit = await verifyAccessPasscode('春山茶事2027');
    assert.equal(hit.matched, true);
    assert.equal(hit.passcodeVersion, 2);

    // Anti-crawler UA detection & silent PoW single-use verification
    assert.ok(detectBlockedCrawlerUa('Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)'));
    assert.ok(detectBlockedCrawlerUa('ClaudeBot/1.0'));
    assert.ok(detectBlockedCrawlerUa('Mozilla/5.0 HeadlessChrome/124.0'));
    assert.equal(
      detectBlockedCrawlerUa('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15'),
      null
    );

    const challenge = createOpenPassChallenge('115.236.48.12', 8);
    let powSol = '0';
    for (let i = 0; i < 100_000; i++) {
      const cand = i.toString(36);
      if (hasLeadingZeroBits(`${challenge.nonce}:${cand}`, challenge.difficulty)) {
        powSol = cand;
        break;
      }
    }

    // Headless webdriver flag rejected & marked for auto-ban
    const headlessCheck = verifyOpenPassChallenge({
      ticket: challenge.ticket,
      powSolution: powSol,
      webdriver: true,
      clientIp: '115.236.48.12',
    });
    assert.equal(headlessCheck.passed, false);
    assert.equal(headlessCheck.shouldAutoBan, true);

    // Real browser solution passes once, replay is blocked
    const okCheck = verifyOpenPassChallenge({
      ticket: challenge.ticket,
      powSolution: powSol,
      webdriver: false,
      clientIp: '115.236.48.12',
    });
    assert.equal(okCheck.passed, true);

    const replayCheck = verifyOpenPassChallenge({
      ticket: challenge.ticket,
      powSolution: powSol,
      webdriver: false,
      clientIp: '115.236.48.12',
    });
    assert.equal(replayCheck.passed, false);
    assert.equal(replayCheck.reason, 'replayed_nonce');
  } finally {
    process.env.DATA_DIR = prevDataDir;
    await fs.rm(localDir, { recursive: true, force: true });
  }
});

test('Studio chat markdown rendering & multi-turn session media retention before first draft', async () => {
  const { renderAgentMarkdownHtml } = await import('../src/scripts/studio-chat-markdown.ts');
  const { collectSessionEffectiveMedia } = await import('../src/lib/agent/session-media.ts');

  // 1) Agent chat bubble Markdown rendering (CJK bold, inline code, ordered list, XSS guard)
  const md = [
    '您看这组想怎么落笔：',
    '',
    '1. **图赏短记（短图文）**：不写虚构的游记',
    '2. **借景生感**：顺着心境拟稿',
    '',
    '标签先为您选了既有的 `#光影` 与 `#日常`，参考 [书斋](https://blog.example.com) 和 [危险](javascript:alert(1)) <script>alert(1)</script>',
  ].join('\n');

  const html = renderAgentMarkdownHtml(md);
  assert.ok(html.includes('<ol><li><strong>图赏短记（短图文）</strong>：不写虚构的游记</li><li><strong>借景生感</strong>：顺着心境拟稿</li></ol>'));
  assert.ok(html.includes('<code>#光影</code>'));
  assert.ok(html.includes('<code>#日常</code>'));
  assert.ok(html.includes('<a href="https://blog.example.com" target="_blank" rel="noopener noreferrer">书斋</a>'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  // 2) Multi-turn co-creation retains Turn 1 images when Turn 2 emits first draft without re-uploading
  const img1 = { type: 'image' as const, src: '/media/2026/12/a.jpg', name: 'a.jpg' };
  const img2 = { type: 'image' as const, src: '/media/2026/12/b.jpg', name: 'b.jpg' };
  const img3 = { type: 'image' as const, src: '/media/2026/12/c.jpg', name: 'c.jpg' };
  const img4 = { type: 'image' as const, src: '/media/2026/12/d.jpg', name: 'd.jpg' };

  const sessionBeforeFirstDraft = {
    sessionId: 'sess_media_keep',
    messages: [
      { id: 'm1', role: 'user' as const, text: '故宫秋日~', media: [img1, img2, img3], createdAt: '2026-12-22T12:00:00Z' },
      { id: 'm2', role: 'assistant' as const, text: '您看想怎么落笔？', createdAt: '2026-12-22T12:00:10Z' },
    ],
    drafts: {},
    latestVersion: null,
    updatedAt: '2026-12-22T12:00:10Z',
  };

  const turn2Media = collectSessionEffectiveMedia(sessionBeforeFirstDraft, []);
  assert.deepEqual(turn2Media.map((m) => m.src), [img1.src, img2.src, img3.src]);

  // 3) After Draft v1 exists, a later turn uploads img4 without drafting, then next turn drafts with all 4 deduplicated
  const sessionAfterV1 = {
    ...sessionBeforeFirstDraft,
    messages: [
      ...sessionBeforeFirstDraft.messages,
      { id: 'm3', role: 'user' as const, text: '再补一张红墙', media: [img4, img2], createdAt: '2026-12-22T12:01:00Z' },
    ],
    drafts: {
      v1: {
        version: 'v1',
        skill: 'moment',
        visibility: 'public' as const,
        tags: ['光影'],
        media: [img1, img2, img3],
        markdown: '秋日三图',
        rawMarkdownFile: '',
        createdAt: '2026-12-22T12:00:30Z',
      },
    },
    latestVersion: 'v1',
  };
  const turn4Media = collectSessionEffectiveMedia(sessionAfterV1, []);
  assert.deepEqual(turn4Media.map((m) => m.src), [img1.src, img2.src, img3.src, img4.src]);
});

test('Publishing new raw markdown post with colliding slug never overwrites previous post unless allowUpdate is set', async () => {
  const localDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-slug-collision-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = localDir;

  try {
    const { createOrSaveRawMarkdownPost, loadAllPostsFromDisk } = await import(
      '../src/lib/storage/posts-repo.ts'
    );

    const md1 = '---\nid: "20261222-v1"\nslug: moment-1222\nskill: moment\nvisibility: public\ntags:\n  - 日常\ntitle: 第一篇故宫秋日\n---\n\n第一篇正文内容。\n';
    const md2 = '---\nid: "20261222-v1"\nslug: moment-1222\nskill: moment\nvisibility: public\ntags:\n  - 读书\ntitle: 第二篇教程存档\n---\n\n第二篇正文内容。\n';

    const p1 = await createOrSaveRawMarkdownPost(md1);
    const p2 = await createOrSaveRawMarkdownPost(md2);

    assert.equal(p1.slug, 'moment-1222');
    assert.equal(p2.slug, 'moment-1222-2');
    assert.notEqual(p1.fileName, p2.fileName);

    const all = await loadAllPostsFromDisk();
    assert.equal(all.length, 2);
    assert.ok(all.some((p) => p.slug === 'moment-1222' && p.title === '第一篇故宫秋日'));
    assert.ok(all.some((p) => p.slug === 'moment-1222-2' && p.title === '第二篇教程存档'));

    // Explicit allowUpdate=true updates target in place without creating a third file
    const md1Updated = md1.replace('第一篇正文内容。', '第一篇修订后正文。');
    const updated = await createOrSaveRawMarkdownPost(md1Updated, { allowUpdate: true });
    assert.equal(updated.slug, 'moment-1222');
    assert.equal(updated.markdown, '第一篇修订后正文。');
    assert.equal((await loadAllPostsFromDisk()).length, 2);
  } finally {
    process.env.DATA_DIR = prevDataDir;
    await fs.rm(localDir, { recursive: true, force: true });
  }
});

test('Agent draft-guard detects ghost draft claims & explicit publish intent for single-shot retry', async () => {
  const { shouldRetryMissingDraft, buildDraftRetryInstruction } = await import(
    '../src/lib/agent/draft-guard.ts'
  );

  // 1) Model falsely claims draft is ready without calling emit_draft -> triggers ghost_claim retry
  const ghost = shouldRetryMissingDraft({
    emittedDraft: false,
    replyText: '已为您按「书斋留声」拟好草稿，您可在右侧预览区试听与微调。',
    userText: '备用',
    aborted: false,
    hasError: false,
  });
  assert.deepEqual(ghost, { retry: true, reason: 'ghost_claim' });
  assert.ok(buildDraftRetryInstruction('ghost_claim', 'v1').includes('emit_draft'));

  // 2) User explicitly asks to post to blog -> triggers explicit_intent retry
  const explicit = shouldRetryMissingDraft({
    emittedDraft: false,
    replyText: '收到，我们可以先聊聊录制背景。',
    userText: '发到博客备用',
    aborted: false,
    hasError: false,
  });
  assert.deepEqual(explicit, { retry: true, reason: 'explicit_intent' });

  // 3) Pure casual question with no draft claim -> does NOT force retry
  const casual = shouldRetryMissingDraft({
    emittedDraft: false,
    replyText: '这首诗出自宋代林逋的《山园小梅》。',
    userText: '暗香浮动月黄昏是谁写的？',
    aborted: false,
    hasError: false,
  });
  assert.deepEqual(casual, { retry: false });

  // 4) Already emitted draft -> never retries
  const done = shouldRetryMissingDraft({
    emittedDraft: true,
    replyText: '已为您拟好草稿，请在右侧预览区查看。',
    userText: '发到博客',
    aborted: false,
    hasError: false,
  });
  assert.deepEqual(done, { retry: false });
});

test('Agent fetch_url tool: provenance guard, SSRF IP policy (with fake-ip allow), payload sniffing & HTML extraction', async () => {
  const {
    classifyFetchedPayload,
    extractReadableHtmlPage,
    extractUrlsFromText,
    fetchWebPage,
    isHostNonPublic,
    isNonPublicIp,
    normalizeUrlForProvenance,
  } = await import('../src/lib/agent/fetch-tools.ts');

  // 1) Provenance normalization & URL extraction from Chinese/English text
  const urls = extractUrlsFromText('帮我看看这篇：https://Example.COM:443/posts/hello/?a=1#top，写条随想');
  assert.deepEqual(urls, ['https://example.com/posts/hello?a=1']);
  assert.equal(normalizeUrlForProvenance('file:///etc/passwd'), null);

  // 2) SSRF IP classification: blocks private/loopback/metadata, ALLOWS 198.18.0.0/15 Clash fake-ip
  assert.equal(isNonPublicIp('127.0.0.1'), true);
  assert.equal(isNonPublicIp('10.0.0.5'), true);
  assert.equal(isNonPublicIp('172.17.0.1'), true);
  assert.equal(isNonPublicIp('192.168.1.1'), true);
  assert.equal(isNonPublicIp('169.254.169.254'), true);
  assert.equal(isNonPublicIp('::1'), true);
  assert.equal(isNonPublicIp('fc00::1'), true);
  assert.equal(isNonPublicIp('198.18.0.12'), false); // Clash fake-ip must NOT be blocked
  assert.equal(isNonPublicIp('93.184.216.34'), false);

  // Dual-stack Clash fake-ip (A=198.18.x, AAAA=fd.. ULA) must NOT be blocked
  assert.equal(
    await isHostNonPublic('example.com', async () => [{ address: '198.18.0.12' }, { address: 'fd00::1' }]),
    false
  );
  // Purely private resolution MUST be blocked
  assert.equal(
    await isHostNonPublic('internal.test', async () => [{ address: '172.17.0.1' }]),
    true
  );

  // 3) Payload classification prevents feeding binary/PDF garbage into LLM
  assert.equal(classifyFetchedPayload(Buffer.from('%PDF-1.7 binary'), 'application/octet-stream'), 'pdf');
  assert.equal(classifyFetchedPayload(Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'image/png'), 'image');
  assert.equal(classifyFetchedPayload(Buffer.from([0x00, 0x01, 0x02]), 'application/octet-stream'), 'binary');
  assert.equal(classifyFetchedPayload(Buffer.from('<!doctype html><html></html>'), 'text/html; charset=utf-8'), 'html');

  // 4) Readable HTML extraction strips scripts/nav/styles and preserves title + article text
  const htmlSample = `<!doctype html><html><head><title>冬至书斋记 &amp; 茶事</title><style>body{color:red}</style></head>
    <body><nav>首页 关于</nav><article><h1>冬至书斋记</h1><p>窗外细雨微寒，煮一壶老丛水仙。</p><script>alert(1)</script></article><footer>版权</footer></body></html>`;
  const extracted = extractReadableHtmlPage(htmlSample, 'https://example.com/tea');
  assert.equal(extracted.title, '冬至书斋记 & 茶事');
  assert.ok(extracted.text.includes('窗外细雨微寒，煮一壶老丛水仙。'));
  assert.ok(!extracted.text.includes('alert(1)'));
  assert.ok(!extracted.text.includes('首页 关于'));

  // 5) Provenance & redirect SSRF enforcement in fetchWebPage
  const allowed = new Set(urls);
  await assert.rejects(
    () =>
      fetchWebPage('https://example.com/posts/hello?a=1&leak=secret', {
        allowedUrls: allowed,
        lookupFn: async () => [{ address: '93.184.216.34' }],
      }),
    /对话中实际出现过/
  );

  // Redirect to private IP must be blocked on hop 2
  await assert.rejects(
    () =>
      fetchWebPage('https://example.com/posts/hello?a=1', {
        allowedUrls: allowed,
        lookupFn: async (h) => (h === 'example.com' ? [{ address: '93.184.216.34' }] : [{ address: '127.0.0.1' }]),
        fetchImpl: async () =>
          new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:4321/studio' } }),
      }),
    /本机或内网地址/
  );

  // Valid public HTML fetch succeeds cleanly
  const fetched = await fetchWebPage('https://example.com/posts/hello?a=1', {
    allowedUrls: allowed,
    lookupFn: async () => [{ address: '93.184.216.34' }],
    fetchImpl: async () =>
      new Response(htmlSample, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }),
  });
  assert.equal(fetched.title, '冬至书斋记 & 茶事');
  assert.ok(fetched.text.includes('煮一壶老丛水仙'));
});

test('Audio FLAC with corrupted STREAMINFO duration header reports real decoded duration & repairs header losslessly', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  const { extractAudioPeaks44, probeMedia } = await import('../src/lib/media/ffmpeg.ts');

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-flac-fix-'));
  const flacPath = path.join(tmpDir, 'trimmed-2s.flac');
  try {
    // Generate a real 2-second 44.1kHz mono FLAC
    await execFileAsync(
      'ffmpeg',
      ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-ar', '44100', '-ac', '1', flacPath],
      { timeout: 15000 }
    );

    // Corrupt FLAC STREAMINFO 36-bit total_samples (lower 4 bits of byte 21 + bytes 22..25) to ~45 minutes (119,205,946 samples)
    const buf = await fs.readFile(flacPath);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'fLaC');
    const fakeSamples = BigInt(44100 * 2703);
    buf[21] = (buf[21] & 0xf0) | Number((fakeSamples >> 32n) & 0x0fn);
    buf[22] = Number((fakeSamples >> 24n) & 0xffn);
    buf[23] = Number((fakeSamples >> 16n) & 0xffn);
    buf[24] = Number((fakeSamples >> 8n) & 0xffn);
    buf[25] = Number(fakeSamples & 0xffn);
    await fs.writeFile(flacPath, buf);

    const corruptedProbe = await probeMedia(flacPath);
    assert.ok((corruptedProbe.duration || 0) > 2000, 'Corrupted FLAC header must initially report ~45min');

    // extractAudioPeaks44 must measure true decoded PCM duration (~2s) AND losslessly repair the FLAC header
    const result = await extractAudioPeaks44(flacPath);
    assert.equal(result.duration, 2);
    assert.equal(result.peaks.length, 44);

    const repairedProbe = await probeMedia(flacPath);
    assert.equal(repairedProbe.duration, 2, 'Repaired FLAC header must report true 2s duration for browser <audio>');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Site config & Theme engine: persistence, variable interpolation, 4 built-in themes, safe CSS & Studio isolation', async () => {
  const localDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-theme-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = localDir;

  try {
    const { getSiteConfig, interpolateSiteCopy, saveSiteConfig } = await import(
      '../src/lib/storage/site-config-repo.ts'
    );
    const {
      BUILT_IN_THEMES,
      buildThemeStyleCss,
      createCustomTheme,
      deleteCustomTheme,
      importThemeFromZipBuffer,
      listAllThemes,
      resolveActiveTheme,
      resolveTimelineLayout,
      sanitizeCustomCss,
    } = await import('../src/lib/storage/themes-repo.ts');
    const { exportThemeAsZipBuffer, sanitizePorchSvg } = await import(
      '../src/lib/storage/theme-pack-zip.ts'
    );

    // 1) Site config defaults, persistence & placeholder interpolation
    const defSite = await getSiteConfig();
    assert.equal(defSite.siteName, 'AnyMlog');
    assert.equal(defSite.ownerName, 'AnyMlog');
    assert.equal(defSite.sealText, 'A');
    assert.equal(defSite.activeThemeId, 'song-ink');

    const { composeStudioSystemPrompt } = await import('../src/lib/agent/draft-guard.ts');
    const { DEFAULT_SYSTEM_PROMPT } = await import('../src/lib/storage/config-repo.ts');
    const renderedSys = composeStudioSystemPrompt({
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      siteName: '林间小记',
      ownerName: '林先生',
      skills: [],
      activeTags: [],
      targetVersion: 'v1',
    });
    assert.ok(renderedSys.includes('「林间小记」个人博客'));
    assert.ok(renderedSys.includes('林先生'));
    assert.ok(!renderedSys.includes('松先生'));
    assert.ok(!renderedSys.includes('书斋'));

    const savedSite = await saveSiteConfig({
      siteName: '林间小记',
      ownerName: '林先生',
      sealText: '林',
      footerTagline: '与少数朋友慢聊',
      porch: {
        ...defSite.porch,
        welcomeBack: '欢迎回来，{name}。{siteName}已备好清茶。',
      },
    });
    assert.equal(savedSite.siteName, '林间小记');
    assert.equal((await getSiteConfig()).ownerName, '林先生');
    assert.equal(
      interpolateSiteCopy(savedSite.porch.welcomeBack, {
        siteName: savedSite.siteName,
        ownerName: savedSite.ownerName,
        name: 'alan',
      }),
      '欢迎回来，alan。林间小记已备好清茶。'
    );

    // 2) 5 built-in v2 themes exist & are protected from deletion
    assert.equal(BUILT_IN_THEMES.length, 5);
    assert.deepEqual(
      BUILT_IN_THEMES.map((t) => t.id),
      ['song-ink', 'mono-noir', 'cobalt-tech', 'velvet-dusk', 'blush-camellia']
    );
    await assert.rejects(() => deleteCustomTheme('velvet-dusk'), /内置主题/);

    // 2.5) Timeline layout resolution (theme-default vs explicit override)
    assert.equal(resolveTimelineLayout(savedSite, BUILT_IN_THEMES[3]), 'top-bar');
    assert.equal(
      resolveTimelineLayout({ ...savedSite, timelineLayout: 'three-col' }, BUILT_IN_THEMES[0]),
      'three-col'
    );

    // 2.6) SVG porch art XSS sanitization (strips script/on* while preserving @keyframes)
    const cleanSvg = sanitizePorchSvg(
      '<svg viewBox="0 0 100 100"><style>@keyframes k{to{opacity:1}}</style><script>alert(1)</script><path d="M0 0" onclick="evil()"/></svg>'
    );
    assert.ok(cleanSvg.includes('<svg') && cleanSvg.includes('@keyframes k'));
    assert.ok(!cleanSvg.includes('<script') && !cleanSvg.includes('onclick'));

    // 2.7) All 4 built-in SVG porch artworks use top-right slot, strict palettes, isolated IDs & 100% lossless sanitizePorchSvg
    const expectedPalettes: Record<string, { prefix: string; colors: string[] }> = {
      'mono-noir': {
        prefix: 'mn-',
        colors: ['#FFFFFF', '#141414', '#595959', '#8C8C8C', '#D4D4D4'],
      },
      'cobalt-tech': {
        prefix: 'ct-',
        colors: ['#F8FAFC', '#2563EB', '#93C5FD', '#DBEAFE', '#CBD5E1'],
      },
      'velvet-dusk': {
        prefix: 'vd-',
        colors: ['#0E0B16', '#C4B5FD', '#A78BFA', '#EEEAF8', '#322A4D'],
      },
      'blush-camellia': {
        prefix: 'bc-',
        colors: ['#FDF9F9', '#8C3F50', '#8F6F76', '#B89BA2', '#D4788B', '#FADCE3', '#FFFDFD'],
      },
    };
    const seenIds = new Set<string>();
    for (const theme of BUILT_IN_THEMES.filter((t) => t.id !== 'song-ink')) {
      const spec = expectedPalettes[theme.id];
      assert.ok(spec, `Missing palette spec for ${theme.id}`);
      assert.equal(theme.porchArt.mode, 'svg');
      assert.equal(theme.porchArt.slot, 'top-right');
      const rawSvg = theme.porchArt.svg || '';
      assert.ok(
        Buffer.byteLength(rawSvg, 'utf8') >= 10_000 && Buffer.byteLength(rawSvg, 'utf8') <= 45_000,
        `${theme.id} SVG byte size (${Buffer.byteLength(rawSvg, 'utf8')}) should stay refined between 10KB and 45KB`
      );
      assert.equal(
        sanitizePorchSvg(rawSvg),
        rawSvg.trim(),
        `${theme.id} porch-art.svg must pass sanitizePorchSvg() 100% losslessly`
      );
      assert.ok(rawSvg.includes('<defs>') && rawSvg.includes('@keyframes '));
      assert.ok(rawSvg.includes('prefers-reduced-motion: reduce'));
      assert.ok(!/filter\s*:|blur\s*\(|<feGaussianBlur/i.test(rawSvg));

      for (const m of rawSvg.matchAll(/\bid="([^"]+)"/g)) {
        const id = m[1];
        assert.ok(id.startsWith(spec.prefix), `${theme.id} SVG id "${id}" must start with "${spec.prefix}"`);
        assert.ok(!seenIds.has(id), `Duplicate SVG defs id "${id}" across built-in themes`);
        seenIds.add(id);
      }

      const allowedHex = new Set(spec.colors.map((c) => c.toUpperCase()));
      for (const hm of rawSvg.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
        const hex = hm[0].toUpperCase();
        assert.ok(
          allowedHex.has(hex),
          `${theme.id} contains off-palette color ${hex} (allowed: ${[...allowedHex].join(', ')})`
        );
      }
    }

    // 3) Custom theme JSON import, hex-to-RGB normalization, dangerous CSS stripping & ZIP round-trip (N=2)
    const custom = await createCustomTheme({
      baseThemeId: 'velvet-dusk',
      theme: {
        name: '极夜紫银',
        tokens: {
          ...BUILT_IN_THEMES[3].tokens,
          primary: '#A78BFA',
        },
        customCss: '@import url("https://evil.test/x.css"); body { letter-spacing: 0.02em; } </style><script>alert(1)</script>',
      },
    });
    assert.equal(custom.builtIn, false);
    assert.equal(custom.tokens.primary, '167 139 250');
    assert.ok(!custom.customCss?.includes('@import'));
    assert.ok(!custom.customCss?.includes('</style'));
    assert.ok(custom.customCss?.includes('letter-spacing: 0.02em'));
    assert.ok(!sanitizeCustomCss('a { width: expression(1); }').includes('expression('));

    // Export built-in velvet-dusk & blush-camellia as Theme Pack v2 .zip and re-import (N=2 lossless SVG round-trip)
    const exportedZip = await exportThemeAsZipBuffer(BUILT_IN_THEMES[3]);
    assert.ok(exportedZip.length > 500 && exportedZip[0] === 0x50 && exportedZip[1] === 0x4b);
    const importedFromZip = await importThemeFromZipBuffer(exportedZip);
    assert.equal(importedFromZip.builtIn, false);
    assert.equal(importedFromZip.defaultTimelineLayout, 'top-bar');
    assert.equal(importedFromZip.porchArt.slot, 'top-right');
    assert.equal(importedFromZip.porchArt.svg, BUILT_IN_THEMES[3].porchArt.svg?.trim());

    const exportedCamelliaZip = await exportThemeAsZipBuffer(BUILT_IN_THEMES[4]);
    const importedCamelliaFromZip = await importThemeFromZipBuffer(exportedCamelliaZip);
    assert.equal(importedCamelliaFromZip.porchArt.slot, 'top-right');
    assert.equal(importedCamelliaFromZip.porchArt.svg, BUILT_IN_THEMES[4].porchArt.svg?.trim());

    const allThemes = await listAllThemes();
    assert.equal(allThemes.length, 8);

    // 4) Preview resolution, stageDark variables & Studio CSS isolation
    const previewed = await resolveActiveTheme(savedSite, custom.id);
    assert.equal(previewed.id, custom.id);
    const frontCss = buildThemeStyleCss(previewed, { isStudio: false });
    const studioCss = buildThemeStyleCss(previewed, { isStudio: true });
    assert.ok(frontCss.includes('--theme-primary: 167 139 250'));
    assert.ok(frontCss.includes('--stage-bg: #0B0912'));
    assert.ok(frontCss.includes('letter-spacing: 0.02em'));
    assert.ok(studioCss.includes('--theme-primary: 167 139 250'));
    assert.ok(studioCss.includes('color-scheme: dark'));
    assert.ok(!studioCss.includes('letter-spacing: 0.02em'));

    assert.equal(await deleteCustomTheme(custom.id), true);
    assert.equal(await deleteCustomTheme(importedFromZip.id), true);
    assert.equal(await deleteCustomTheme(importedCamelliaFromZip.id), true);
    assert.equal((await listAllThemes()).length, 5);
  } finally {
    process.env.DATA_DIR = prevDataDir;
    await fs.rm(localDir, { recursive: true, force: true });
  }
});

test('Pre-launch security & concurrency hardening: script-safe JSON, open-redirect guard, prod seed/key fail-closed, SSRF multi-A & concurrent locks', async () => {
  const { serializeSafeInlineJson } = await import('../src/lib/markdown.ts');
  const { sanitizeInternalRedirect } = await import('../src/lib/auth/porch-guard.ts');
  const { fetchSafeRemoteBuffer, isHostNonPublic } = await import('../src/lib/agent/fetch-tools.ts');
  const { encryptSecret } = await import('../src/lib/storage/crypto.ts');
  const { ensureSeedData } = await import('../src/lib/storage/seed.ts');
  const { createPostOnDisk, loadAllPostsFromDisk } = await import('../src/lib/storage/posts-repo.ts');
  const {
    commitAgentTurnToDraftSession,
    getDraftSession,
    saveDraftSession,
    updateDraftVersionInSession,
  } = await import('../src/lib/storage/draft-sessions-repo.ts');

  // 1) Script-safe inline JSON serialization blocks </script> & <!-- breakout while preserving exact JSON.parse fidelity
  const payload = {
    cmt: '</script><script>window.__pwned=1</script><!--\u2028\u2029&test',
  };
  const safeJson = serializeSafeInlineJson(payload);
  assert.ok(!safeJson.includes('</script'), 'Must escape </script> inside inline JSON');
  assert.ok(!safeJson.includes('<script'), 'Must escape <script> inside inline JSON');
  assert.ok(!safeJson.includes('<!--'), 'Must escape HTML comment open inside inline JSON');
  assert.deepEqual(JSON.parse(safeJson), payload);

  // 2) Open-redirect guard blocks //evil.com, /\evil.com, external URLs & control chars
  assert.equal(sanitizeInternalRedirect('//evil.com/phish'), '/timeline');
  assert.equal(sanitizeInternalRedirect('/\\evil.com/phish'), '/timeline');
  assert.equal(sanitizeInternalRedirect('https://evil.com/phish'), '/timeline');
  assert.equal(sanitizeInternalRedirect('javascript:alert(1)'), '/timeline');
  assert.equal(sanitizeInternalRedirect('/\u0000evil'), '/timeline');
  assert.equal(
    sanitizeInternalRedirect('/post/winter-bookshelf?from=search#comments'),
    '/post/winter-bookshelf?from=search#comments'
  );

  // 3) SSRF multi-record DNS guard & remote media fetcher
  assert.equal(
    await isHostNonPublic('rebind.evil.test', async () => [
      { address: '93.184.216.34' },
      { address: '127.0.0.1' },
    ]),
    true,
    'Multi-record DNS containing any private/loopback IPv4 must be blocked'
  );
  assert.equal(
    await isHostNonPublic('npm-bridge.evil.test', async () => [
      { address: '93.184.216.34' },
      { address: '172.17.0.1' },
    ]),
    true,
    'Multi-record DNS containing Docker bridge 172.17.0.1 must be blocked'
  );
  await assert.rejects(
    () =>
      fetchSafeRemoteBuffer('http://172.17.0.1:81/api', {
        lookupFn: async () => [{ address: '172.17.0.1' }],
      }),
    /本机或内网地址/
  );
  await assert.rejects(
    () =>
      fetchSafeRemoteBuffer('https://cdn.example.com/big.mp4', {
        maxBytes: 16,
        lookupFn: async () => [{ address: '93.184.216.34' }],
        fetchImpl: async () => new Response(new Uint8Array(64), { status: 200 }),
      }),
    /超过 20MB 上限/
  );

  // 4) Production Fail-Closed secret validation & zero-demo-data initialization
  const prodDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mrsong-prod-guard-'));
  const prevDataDir = process.env.DATA_DIR;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevMasterKey = process.env.MASTER_KEY;
  const prevAdminPwd = process.env.INITIAL_ADMIN_PASSWORD;

  try {
    process.env.DATA_DIR = prodDir;
    process.env.NODE_ENV = 'production';

    // Default / placeholder MASTER_KEY must throw in production
    process.env.MASTER_KEY = 'mrsong-dev-master-key-please-replace-in-prod-2026';
    assert.throws(() => encryptSecret('test'), /Production environment requires/);

    // Default mrsong2026 admin password must throw on first boot in production
    process.env.MASTER_KEY = 'prod-strong-random-master-key-32-bytes-minimum-ok';
    process.env.INITIAL_ADMIN_PASSWORD = 'mrsong2026';
    await assert.rejects(() => ensureSeedData(), /INITIAL_ADMIN_PASSWORD/);

    // Valid strong production secrets succeed AND never seed demo whitelist ("Alex"/"周牧"), demo posts, or active MCP tokens
    process.env.INITIAL_ADMIN_PASSWORD = 'Prod-Strong-Admin-Password-2026!';
    await ensureSeedData();
    assert.equal(await findWhitelistedFriend('Alex'), null, 'Production boot must NOT seed demo friend Alex');
    assert.equal(await findWhitelistedFriend('周牧'), null, 'Production boot must NOT seed demo friend 周牧');
    assert.equal((await loadAllPostsFromDisk()).length, 0, 'Production boot must NOT seed demo posts');
    const prodMcp = await getMcpAdminView();
    assert.equal(prodMcp.enabled, false, 'Production MCP must default to disabled until enabled by admin');
    assert.equal(prodMcp.tokens.length, 0, 'Production boot must NOT auto-create starter MCP tokens');

    // Passcode decryption failure must Fail-Closed (never fall back to DEFAULT_PASSCODE)
    const { DEFAULT_PASSCODE, getAccessControlState, verifyAccessPasscode } = await import(
      '../src/lib/storage/access-mode-repo.ts'
    );
    await getAccessControlState();
    process.env.MASTER_KEY = 'different-rotated-master-key-32-bytes-minimum-99';
    const failClosed = await verifyAccessPasscode(DEFAULT_PASSCODE);
    assert.equal(failClosed.matched, false, 'Corrupted/unreadable encrypted passcode must Fail-Closed');

    // 5) Concurrent post creation with identical custom slug & concurrent draft session patch + Agent turn commit
    process.env.NODE_ENV = prevNodeEnv;
    const [cp1, cp2] = await Promise.all([
      createPostOnDisk({ slug: 'concurrent-note', skill: 'moment', tags: ['日常'], markdown: '并发第一篇' }),
      createPostOnDisk({ slug: 'concurrent-note', skill: 'moment', tags: ['日常'], markdown: '并发第二篇' }),
    ]);
    assert.notEqual(cp1.slug, cp2.slug, 'Concurrent identical custom slugs must serialize and deduplicate');
    assert.equal((await loadAllPostsFromDisk()).length, 2);

    const ds = await getDraftSession('sess_race');
    ds.drafts.v1 = {
      version: 'v1',
      skill: 'moment',
      visibility: 'public',
      title: '初稿标题',
      tags: ['日常'],
      media: [],
      markdown: '初稿正文',
      rawMarkdownFile: '',
      createdAt: new Date().toISOString(),
    };
    ds.latestVersion = 'v1';
    await saveDraftSession(ds);

    await Promise.all([
      updateDraftVersionInSession('sess_race', 'v1', { title: '手改保留标题', visibility: 'private' }),
      commitAgentTurnToDraftSession('sess_race', {
        userMessage: { id: 'u2', role: 'user', text: '再拟一版', createdAt: new Date().toISOString() },
        assistantMessage: { id: 'a2', role: 'assistant', text: '已生成 v2', draftVersion: 'v2', createdAt: new Date().toISOString() },
        emittedDraft: {
          version: 'v2',
          skill: 'moment',
          visibility: 'public',
          tags: ['茶事'],
          media: [],
          markdown: '二稿正文',
          rawMarkdownFile: '',
          createdAt: new Date().toISOString(),
        },
      }),
    ]);
    const mergedSession = await getDraftSession('sess_race');
    assert.equal(mergedSession.drafts.v1?.title, '手改保留标题', 'Concurrent inline patch on v1 must not be overwritten by Agent turn commit');
    assert.equal(mergedSession.drafts.v1?.visibility, 'private');
    assert.equal(mergedSession.drafts.v2?.markdown, '二稿正文');
  } finally {
    process.env.DATA_DIR = prevDataDir;
    process.env.NODE_ENV = prevNodeEnv;
    process.env.MASTER_KEY = prevMasterKey;
    process.env.INITIAL_ADMIN_PASSWORD = prevAdminPwd;
    await fs.rm(prodDir, { recursive: true, force: true });
  }
});

test('Headless API independent token lifecycle, strict MCP isolation & universal SKILL.md template', async () => {
  const localDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-headless-api-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = localDir;

  try {
    const {
      createHeadlessApiToken,
      getHeadlessApiConfig,
      getHeadlessApiConfigForAdmin,
      recordHeadlessApiCallLog,
      revokeHeadlessApiToken,
      setHeadlessApiEnabled,
      verifyHeadlessApiBearerToken,
    } = await import('../src/lib/storage/headless-api-repo.ts');
    const { createMcpToken, setMcpEnabled, verifyMcpBearerToken } = await import(
      '../src/lib/storage/config-repo.ts'
    );
    const { buildUniversalAgentSkillMarkdown } = await import('../src/lib/api/skill-template.ts');

    // 1) Disabled by default with zero preset tokens
    const initCfg = await getHeadlessApiConfig();
    assert.equal(initCfg.enabled, false);
    assert.equal(initCfg.tokens.length, 0);

    const created = await createHeadlessApiToken('Orca-Mac');
    assert.ok(created.token.startsWith('msapi_orcamac_'));

    // Disabled state returns 403 even with valid token
    const whileDisabled = await verifyHeadlessApiBearerToken(`Bearer ${created.token}`);
    assert.equal(whileDisabled.valid, false);
    assert.equal(whileDisabled.statusCode, 403);

    // 2) Enable Headless API & verify strict isolation against MCP Token
    await setHeadlessApiEnabled(true);
    await setMcpEnabled(true);
    const mcpTok = await createMcpToken('ClaudeCode');

    const okHeadless = await verifyHeadlessApiBearerToken(`Bearer ${created.token}`);
    assert.equal(okHeadless.valid, true);
    assert.equal(okHeadless.clientName, 'Orca-Mac');

    // MCP token MUST be rejected by Headless API verifier
    const mcpOnHeadless = await verifyHeadlessApiBearerToken(`Bearer ${mcpTok.token}`);
    assert.equal(mcpOnHeadless.valid, false);
    assert.equal(mcpOnHeadless.statusCode, 401);

    // Headless API token MUST be rejected by MCP verifier
    const headlessOnMcp = await verifyMcpBearerToken(`Bearer ${created.token}`);
    assert.equal(headlessOnMcp.valid, false);

    // 3) Audit logging & immediate revocation
    await recordHeadlessApiCallLog({
      tokenId: created.id,
      clientName: created.clientName,
      endpoint: 'POST /api/v1/media',
      status: 'ok',
      durationMs: 42,
      summary: '上传 2 张原图',
    });
    const adminView = await getHeadlessApiConfigForAdmin();
    assert.equal(adminView.tokens[0]?.tokenValue, created.token);
    assert.ok(adminView.tokens[0]?.lastUsedAt);
    assert.equal(adminView.recentCalls[0]?.endpoint, 'POST /api/v1/media');

    await revokeHeadlessApiToken(created.id);
    const afterRevoke = await verifyHeadlessApiBearerToken(`Bearer ${created.token}`);
    assert.equal(afterRevoke.valid, false);
    assert.equal(afterRevoke.statusCode, 401);

    // 4) Universal Agent SKILL.md contains standard curl + env vars + autoPublish
    const skillMd = buildUniversalAgentSkillMarkdown({
      siteName: '松先生',
      siteUrl: 'https://blog.example.com/',
    });
    assert.ok(skillMd.includes('name: mr-song-publish'));
    assert.ok(skillMd.includes('MR_SONG_URL="https://blog.example.com"'));
    assert.ok(skillMd.includes('MR_SONG_API_TOKEN'));
    assert.ok(skillMd.includes('/api/v1/media'));
    assert.ok(skillMd.includes('autoPublish'));
  } finally {
    process.env.DATA_DIR = prevDataDir;
    await fs.rm(localDir, { recursive: true, force: true });
  }
});

test('Full 24-tag Markdown prose engine, theme-linked prose CSS vars & SiteConfig.prose N=2 persistence', async () => {
  const localDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-prose-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = localDir;

  try {
    const { renderMarkdownSafe } = await import('../src/lib/markdown.ts');
    const { getSiteConfig, saveSiteConfig } = await import('../src/lib/storage/site-config-repo.ts');
    const { BUILT_IN_THEMES, buildThemeStyleCss } = await import('../src/lib/storage/themes-repo.ts');

    const md = [
      '## 宣纸秩序',
      '### 三级标题',
      '#### 四级小标题',
      '##### 五级小标题',
      '###### 六级小标题',
      '',
      '这里有**加粗**、++下划线重点++、==荧光笔高亮==、*斜体*、~~删除线~~、`==code不被解析== ++也不解析++`、<kbd>⌘</kbd>、CO<sub>2</sub>、10<sup>2</sup>、[外链](https://example.com)[^n1]。',
      '',
      '- 主项',
      '  - 嵌套子项',
      '',
      '1. 第一条',
      '2. 第二条',
      '',
      '- [x] 已完成任务',
      '- [ ] 待办任务',
      '',
      '> [!TIP] 小贴士',
      '> 善用荧光笔高亮。',
      '',
      '```prompt',
      '保留 ==原文代码== 不转换',
      '```',
      '',
      '<details open><summary>展开详情</summary>隐藏内容</details>',
      '',
      '| 列A | 列B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '---',
      '',
      '<script>alert("xss")</script>',
      '',
      '[^n1]: 脚注说明内容',
    ].join('\n');

    const html = renderMarkdownSafe(md);
    assert.ok(html.includes('prose-h2-badge') && html.includes('prose-h2-part') && html.includes('<span class="prose-h2-text">宣纸秩序</span>'));
    assert.ok(html.includes('<h3>三级标题</h3>'));
    assert.ok(html.includes('<h4>四级小标题</h4>'));
    assert.ok(html.includes('<h5>五级小标题</h5>'));
    assert.ok(html.includes('<h6>六级小标题</h6>'));
    assert.ok(html.includes('<strong>加粗</strong>'));
    assert.ok(html.includes('<u class="prose-underline">下划线重点</u>'));
    assert.ok(html.includes('<mark class="prose-mark">荧光笔高亮</mark>'));
    assert.ok(html.includes('<code>==code不被解析== ++也不解析++</code>'));
    assert.ok(html.includes('<kbd>⌘</kbd>'));
    assert.ok(html.includes('<sub>2</sub>') && html.includes('<sup>2</sup>'));
    assert.ok(html.includes('prose-ext-link'));
    assert.ok(html.includes('prose-task-list') && html.includes('prose-task-item is-checked'));
    assert.ok(html.includes('prose-callout-tip'));
    assert.ok(html.includes('prose-code-card') && html.includes('prose-code-copy') && html.includes('PROMPT'));
    assert.ok(html.includes('prose-details') && html.includes('<summary>展开详情</summary>'));
    assert.ok(html.includes('prose-table-wrap') && html.includes('<table>'));
    assert.ok(html.includes('prose-footnotes') && html.includes('脚注说明内容'));
    assert.ok(!html.includes('<script>'));

    // N=2 persistence + reset to theme default
    const s1 = await saveSiteConfig({ prose: { highlightStyle: 'block', highlightColor: '#B8DEC7', h2Style: 'left-bar' } });
    assert.equal(s1.prose?.highlightStyle, 'block');
    assert.equal(s1.prose?.highlightColor, '#B8DEC7');
    assert.equal(s1.prose?.h2Style, 'left-bar');

    const s2 = await saveSiteConfig({ prose: { codeStyle: 'minimal-paper' } });
    assert.equal(s2.prose?.highlightStyle, 'block', 'N=2 partial update must preserve previous prose fields');
    assert.equal(s2.prose?.codeStyle, 'minimal-paper');

    const customProseTheme = {
      ...BUILT_IN_THEMES[0],
      prose: { ...BUILT_IN_THEMES[0].prose, markHex: '#B8DEC7' },
    };
    const css = buildThemeStyleCss(customProseTheme, { isStudio: false });
    assert.ok(css.includes('--prose-mark-rgb: 184 222 199'));
    assert.ok(css.includes('--prose-h2-bg: #1A1C1A'));

    const reset = await saveSiteConfig({ prose: null });
    assert.equal(reset.prose, null);
    assert.equal((await getSiteConfig()).prose, null);
  } finally {
    process.env.DATA_DIR = prevDataDir;
    await fs.rm(localDir, { recursive: true, force: true });
  }
});
