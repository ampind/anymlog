import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  applyDraftTextPatch,
  buildCompactHistoryMessages,
  buildDraftVersionObject,
  createPatchDraftTool,
} from '../src/lib/agent/draft-patch';
import { buildInlineEditMessages, INLINE_CONTEXT_WINDOW_CHARS } from '../src/lib/agent/inline-edit';
import { composeStudioSystemPrompt } from '../src/lib/agent/draft-guard';
import type { DraftSessionData, DraftVersion } from '../src/lib/storage/types';

test('Phase 1: applyDraftTextPatch enforces exact unique match and preserves untouched paragraphs (N=2)', async () => {
  const original = [
    '第一段：作者刚刚手动精修的文字，绝不可被 AI 改坏。',
    '',
    '第二段：这里有一句略显生硬的过渡句，综上所述我们需要调整。',
    '',
    '第三段：保留原来的结尾情绪。',
  ].join('\n');

  // Round 1: patch paragraph 2 only
  const r1 = applyDraftTextPatch(original, {
    oldString: '第二段：这里有一句略显生硬的过渡句，综上所述我们需要调整。',
    newString: '第二段：把过渡句改得更自然克制。',
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.replacements, 1);
  assert.ok(r1.markdown?.includes('第一段：作者刚刚手动精修的文字，绝不可被 AI 改坏。'));
  assert.ok(r1.markdown?.includes('第二段：把过渡句改得更自然克制。'));
  assert.ok(r1.markdown?.includes('第三段：保留原来的结尾情绪。'));

  // Round 2 (N=2): patch paragraph 3 on top of Round 1, verifying Round 1 edit is preserved
  const r2 = applyDraftTextPatch(r1.markdown!, {
    oldString: '第三段：保留原来的结尾情绪。',
    newString: '第三段：傍晚风起，收笔于此。',
  });
  assert.equal(r2.ok, true);
  assert.ok(r2.markdown?.includes('第一段：作者刚刚手动精修的文字，绝不可被 AI 改坏。'));
  assert.ok(r2.markdown?.includes('第二段：把过渡句改得更自然克制。'));
  assert.ok(r2.markdown?.includes('第三段：傍晚风起，收笔于此。'));

  // Missing string returns explicit error
  const miss = applyDraftTextPatch(r2.markdown!, {
    oldString: '不存在的句子',
    newString: '替换',
  });
  assert.equal(miss.ok, false);
  assert.ok(miss.error?.includes('未在当前最新草稿中找到'));

  // Ambiguous multi-match requires replaceAll or longer context
  const dup = applyDraftTextPatch('茶香浮动。\n\n茶香浮动。', {
    oldString: '茶香浮动。',
    newString: '墨香浮动。',
  });
  assert.equal(dup.ok, false);
  assert.ok(dup.error?.includes('命中了 2 处'));

  const dupAll = applyDraftTextPatch('茶香浮动。\n\n茶香浮动。', {
    oldString: '茶香浮动。',
    newString: '墨香浮动。',
    replaceAll: true,
  });
  assert.equal(dupAll.ok, true);
  assert.equal(dupAll.replacements, 2);
  assert.equal(dupAll.markdown, '墨香浮动。\n\n墨香浮动。');
});

test('Phase 1: createPatchDraftTool executes N=2 sequential versioned updates and persists metadata', async () => {
  const v1 = buildDraftVersionObject({
    version: 'v1',
    skill: 'article',
    visibility: 'public',
    title: '旧标题',
    excerpt: '旧摘要',
    tags: ['日常'],
    media: [],
    markdown: '段落一（人工精修）\n\n段落二（待改）',
  });

  const emitted: DraftVersion[] = [];
  const tool1 = createPatchDraftTool({
    baseDraft: v1,
    targetVersion: 'v2',
    effectiveMedia: [],
    allSkills: [{ slug: 'article', name: '深度长文' }],
    ownerName: '松先生',
    buildDraftVersionObject,
    onDraftReady: (d) => emitted.push(d),
  });

  await tool1.execute('call_1', {
    old_string: '段落二（待改）',
    new_string: '段落二（第一轮润色）',
    title: '新标题',
  });
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].version, 'v2');
  assert.equal(emitted[0].title, '新标题');
  assert.equal(emitted[0].markdown, '段落一（人工精修）\n\n段落二（第一轮润色）');

  // N=2: second patch on v2 -> v3 only toggling visibility & tags
  const tool2 = createPatchDraftTool({
    baseDraft: emitted[0],
    targetVersion: 'v3',
    effectiveMedia: [],
    allSkills: [{ slug: 'article', name: '深度长文' }],
    ownerName: '松先生',
    buildDraftVersionObject,
    onDraftReady: (d) => emitted.push(d),
  });
  await tool2.execute('call_2', { visibility: 'private', tags: ['读书', '随想'] });
  assert.equal(emitted.length, 2);
  assert.equal(emitted[1].version, 'v3');
  assert.equal(emitted[1].visibility, 'private');
  assert.deepEqual(emitted[1].tags, ['读书', '随想']);
  assert.equal(emitted[1].markdown, '段落一（人工精修）\n\n段落二（第一轮润色）');
});

test('Phase 1: buildCompactHistoryMessages injects only latest draft full body once', () => {
  const v1 = buildDraftVersionObject({
    version: 'v1',
    skill: 'article',
    tags: ['日常'],
    media: [],
    markdown: 'OLD_BODY_V1_SHOULD_NOT_REPEAT',
  });
  const v2 = buildDraftVersionObject({
    version: 'v2',
    skill: 'article',
    tags: ['日常'],
    media: [],
    markdown: 'LATEST_BODY_V2_GROUND_TRUTH',
  });

  const session: DraftSessionData = {
    sessionId: 'sess_compact',
    editingSlug: null,
    latestVersion: 'v2',
    drafts: { v1, v2 },
    messages: [
      { id: 'm1', role: 'user', text: '写一篇', createdAt: '2026-12-24T01:00:00Z' },
      { id: 'm2', role: 'assistant', text: '已起草 v1', draftVersion: 'v1', createdAt: '2026-12-24T01:00:05Z' },
      { id: 'm3', role: 'user', text: '改一下', createdAt: '2026-12-24T01:01:00Z' },
      { id: 'm4', role: 'assistant', text: '已改 v2', draftVersion: 'v2', createdAt: '2026-12-24T01:01:05Z' },
      { id: 'm5', role: 'user', text: '再调语气', createdAt: '2026-12-24T01:02:00Z' },
    ],
    createdAt: '2026-12-24T01:00:00Z',
    updatedAt: '2026-12-24T01:02:00Z',
  };

  const history = buildCompactHistoryMessages({
    session,
    model: { api: 'openai-completions', provider: 'test', id: 'test-model' },
  });
  const joined = JSON.stringify(history);
  assert.equal(joined.includes('OLD_BODY_V1_SHOULD_NOT_REPEAT'), false, 'Older draft body must not bloat history');
  assert.equal(joined.includes('LATEST_BODY_V2_GROUND_TRUTH'), true, 'Latest draft body must be injected once');
});

test('Phase 1: inline-edit prompt bounds before/after context to 500 chars & enforces anti-hallucination rules', () => {
  const longBefore = '前'.repeat(900);
  const longAfter = '后'.repeat(900);
  const { systemPrompt, userPrompt } = buildInlineEditMessages({
    selectedText: '今天下雨了，有点冷。',
    beforeText: longBefore,
    afterText: longAfter,
    preset: 'polish',
    systemPrompt: '你是 {siteName} 的协作助手，协助 {ownerName} 整理文字。',
    siteName: '松先生',
    ownerName: '松先生',
  });

  assert.ok(systemPrompt.includes('先保真意，再做修辞'));
  assert.ok(systemPrompt.includes('纯净输出'));
  const beforeMatch = userPrompt.match(/<before-context>\n([\s\S]*?)\n<\/before-context>/);
  const afterMatch = userPrompt.match(/<after-context>\n([\s\S]*?)\n<\/after-context>/);
  assert.equal(beforeMatch?.[1].length, INLINE_CONTEXT_WINDOW_CHARS);
  assert.equal(afterMatch?.[1].length, INLINE_CONTEXT_WINDOW_CHARS);

  const studioPrompt = composeStudioSystemPrompt({
    systemPrompt: '基础设定',
    siteName: 'anymlog',
    ownerName: '松先生',
    skills: [],
    activeTags: [],
    targetVersion: 'v2',
  });
  assert.ok(studioPrompt.includes('patch_draft'));
  assert.ok(studioPrompt.includes('先保真意，再做修辞'));
});

test('Phase 1: draft session disk persistence N=2 roundtrip for restore-to-history workflow', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-phase1-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  try {
    const repo = await import('../src/lib/storage/draft-sessions-repo');
    const v1 = buildDraftVersionObject({
      version: 'v1',
      skill: 'moment',
      tags: ['日常'],
      media: [],
      markdown: '第一版初稿内容',
    });
    const v2 = buildDraftVersionObject({
      version: 'v2',
      skill: 'moment',
      tags: ['日常'],
      media: [],
      markdown: '第二版改坏了的内容',
    });

    await repo.commitAgentTurnToDraftSession('sess_restore', {
      userMessage: { id: 'u1', role: 'user', text: '写一版', createdAt: new Date().toISOString() },
      assistantMessage: { id: 'a1', role: 'assistant', text: 'v1', draftVersion: 'v1', createdAt: new Date().toISOString() },
      emittedDraft: v1,
    });
    await repo.commitAgentTurnToDraftSession('sess_restore', {
      userMessage: { id: 'u2', role: 'user', text: '再改一版', createdAt: new Date().toISOString() },
      assistantMessage: { id: 'a2', role: 'assistant', text: 'v2', draftVersion: 'v2', createdAt: new Date().toISOString() },
      emittedDraft: v2,
    });

    // Restore v1 into v2 (N=2 write verification)
    const restored = await repo.updateDraftVersionInSession('sess_restore', 'v2', {
      markdown: v1.markdown,
      tags: v1.tags,
    });
    assert.ok(restored);
    assert.equal(restored.markdown, '第一版初稿内容');

    const loaded = await repo.getDraftSession('sess_restore');
    assert.equal(loaded.drafts.v1.markdown, '第一版初稿内容');
    assert.equal(loaded.drafts.v2.markdown, '第一版初稿内容');
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Feature A (Style Memory): N=2 enqueue, dedup, approve into STYLE_MEMORY.md, and dismiss persistence', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-style-mem-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  try {
    const sm = await import('../src/lib/agent/style-memory');
    assert.equal(sm.hasMeaningfulDraftEdits('同一句', '同一句'), false);
    assert.equal(sm.hasMeaningfulDraftEdits('今天下雨了，有点冷。', '今天下雨了，确实有点冷。'), false);
    assert.equal(sm.hasMeaningfulDraftEdits('今天下雨了，有点冷。', '今天下午西湖边落了细雨，风里带着淡淡的桂花香，沿着石板路走了一圈，凉意正好。'), true);

    const parsed = sm.parseStyleSuggestionJson('```json\n[{"rule":"避免使用综上所述等套话","evidence":"作者删去了过渡词"}]\n```');
    assert.equal(parsed.length, 1);

    // Round 1 enqueue + approve
    const q1 = await sm.enqueueStyleSuggestions(
      [
        { rule: '避免使用综上所述等套话', evidence: '删去套话' },
        { rule: '标题克制不超过12字', evidence: '缩短标题' },
      ],
      'post-1'
    );
    assert.equal(q1.length, 2);
    const appr1 = await sm.approveStyleSuggestion(q1[0].id);
    assert.ok(appr1.memory.includes('避免使用综上所述等套话'));
    assert.equal(appr1.suggestions.length, 1);

    // Round 2 (N=2): duplicate rule is ignored, new rule is appended without overwriting Round 1
    const q2 = await sm.enqueueStyleSuggestions(
      [
        { rule: '避免使用综上所述等套话', evidence: '重复规则应去重' },
        { rule: '段落短促不堆长句', evidence: '拆分长段' },
      ],
      'post-2'
    );
    assert.equal(q2.length, 2);
    const newItem = q2.find((x) => x.rule === '段落短促不堆长句');
    assert.ok(newItem);
    const appr2 = await sm.approveStyleSuggestion(newItem!.id);
    assert.ok(appr2.memory.includes('避免使用综上所述等套话'));
    assert.ok(appr2.memory.includes('段落短促不堆长句'));

    // Dismiss remaining
    const afterDismiss = await sm.dismissStyleSuggestion(appr2.suggestions[0].id);
    assert.equal(afterDismiss.length, 0);
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Feature B (Material Composer): aggregates multiple posts and deduplicates images cleanly', async () => {
  const { buildMaterialComposePrompt } = await import('../src/scripts/studio-material-compose');
  const res = buildMaterialComposePrompt([
    {
      slug: 'note-1',
      skill: 'moment',
      title: '西湖微雨',
      createdAt: '2026-12-20T10:00:00Z',
      tags: ['行路'],
      markdown: '第一条碎片记录',
      media: [{ type: 'image', src: '/api/media/a.jpg' }],
    },
    {
      slug: 'note-2',
      skill: 'moment',
      createdAt: '2026-12-21T15:00:00Z',
      tags: ['茶事'],
      markdown: '第二条碎片记录',
      media: [
        { type: 'image', src: '/api/media/a.jpg' },
        { type: 'image', src: '/api/media/b.jpg' },
      ],
    },
  ]);

  assert.ok(res.promptText.includes('2 条碎片素材'));
  assert.ok(res.promptText.includes('【素材 1 · 2026-12-20 · 《西湖微雨》 [#行路]】'));
  assert.ok(res.promptText.includes('第一条碎片记录'));
  assert.ok(res.promptText.includes('第二条碎片记录'));
  assert.equal(res.images.length, 2);
});

test('Feature C (OG Link Cards): parses OG metadata, filters media links, and persists linkCards N=2 on disk', async () => {
  const { parseOgMetadataFromHtml, extractLinkCardCandidatesFromMarkdown } = await import('../src/lib/link-preview');
  const html = `
    <html><head>
      <title>Fallback Title</title>
      <meta property="og:title" content="Astro &amp; Markdown Guide" />
      <meta property="og:description" content="Fast content-driven web framework." />
      <meta property="og:site_name" content="Astro Docs" />
      <meta property="og:image" content="/og-cover.png" />
    </head><body></body></html>
  `;
  const meta = parseOgMetadataFromHtml(html, 'https://docs.astro.build/en/getting-started/');
  assert.equal(meta.title, 'Astro & Markdown Guide');
  assert.equal(meta.description, 'Fast content-driven web framework.');
  assert.equal(meta.siteName, 'Astro Docs');
  assert.equal(meta.imageUrl, 'https://docs.astro.build/og-cover.png');

  const urls = extractLinkCardCandidatesFromMarkdown(
    '看文章 https://example.com/a 和图片 https://example.com/pic.png 以及代码里的 ```\nhttps://ignored.com\n``` 与 https://example.com/b'
  );
  assert.deepEqual(urls, ['https://example.com/a', 'https://example.com/b']);

  // N=2 persistence roundtrip via posts-repo
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-linkcards-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  try {
    const repo = await import('../src/lib/storage/posts-repo');
    const created = await repo.createPostOnDisk({
      slug: 'link-card-test',
      skill: 'moment',
      markdown: '分享一篇好文 https://docs.astro.build/',
      tags: ['读书'],
      linkCards: [{ url: 'https://docs.astro.build/', title: 'Astro Docs', siteName: 'Astro' }],
    });
    assert.equal(created.linkCards?.length, 1);

    // Round 2 update preserves existing linkCards when not overridden, and updates when passed
    const updated1 = await repo.updatePostOnDisk('link-card-test', { title: '好文分享' });
    assert.equal(updated1.linkCards?.length, 1);
    assert.equal(updated1.linkCards?.[0].title, 'Astro Docs');

    const updated2 = await repo.updatePostOnDisk('link-card-test', {
      linkCards: [
        { url: 'https://docs.astro.build/', title: 'Astro Docs', siteName: 'Astro' },
        { url: 'https://example.com/', title: 'Example', image: '/media/link-covers/abc.png' },
      ],
    });
    assert.equal(updated2.linkCards?.length, 2);
    assert.equal(updated2.linkCards?.[1].image, '/media/link-covers/abc.png');
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Media GC (N=2): deletes unreferenced draft/post/edit/link-cover media while strictly protecting shared assets', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-media-gc-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  try {
    const mediaRoot = path.join(tmpDir, 'media');
    await fs.mkdir(path.join(mediaRoot, '2026/12'), { recursive: true });
    await fs.mkdir(path.join(mediaRoot, 'link-covers'), { recursive: true });

    const files = {
      shared: path.join(mediaRoot, '2026/12/shared.jpg'),
      draftOnlyImg: path.join(mediaRoot, '2026/12/draft-only.jpg'),
      draftOnlyPoster: path.join(mediaRoot, '2026/12/draft-poster.jpg'),
      postExtraImg: path.join(mediaRoot, '2026/12/post-extra.jpg'),
      postInlineImg: path.join(mediaRoot, '2026/12/post-inline.jpg'),
      ogCover: path.join(mediaRoot, 'link-covers/og-1.png'),
    };
    for (const p of Object.values(files)) {
      await fs.writeFile(p, Buffer.from('mock-media-bytes'));
    }

    const exists = async (p: string) => {
      try {
        await fs.access(p);
        return true;
      } catch {
        return false;
      }
    };

    const gc = await import('../src/lib/storage/media-gc');
    assert.equal(gc.resolveSafeMediaDiskPath('/media/../../etc/passwd'), null);
    assert.equal(gc.resolveSafeMediaDiskPath('https://example.com/a.jpg'), null);

    const postsRepo = await import('../src/lib/storage/posts-repo');
    const draftsRepo = await import('../src/lib/storage/draft-sessions-repo');

    // Create a post referencing shared.jpg, post-extra.jpg, inline post-inline.jpg, and og-1.png
    await postsRepo.createPostOnDisk({
      slug: 'gc-post-1',
      skill: 'moment',
      markdown: '正文附图 ![inline](/media/2026/12/post-inline.jpg)',
      tags: ['日常'],
      media: [
        { type: 'image', src: '/media/2026/12/shared.jpg' },
        { type: 'image', src: '/media/2026/12/post-extra.jpg' },
      ],
      linkCards: [{ url: 'https://example.com', title: 'Ex', image: '/media/link-covers/og-1.png' }],
    });

    // Create a draft referencing shared.jpg (shared with post!) + draft-only.jpg + draft-poster.jpg
    await draftsRepo.commitAgentTurnToDraftSession('sess_gc_1', {
      userMessage: {
        id: 'u1',
        role: 'user',
        text: '测试草稿',
        media: [
          { type: 'image', src: '/media/2026/12/shared.jpg' },
          { type: 'video', src: '/media/2026/12/draft-only.jpg', poster: '/media/2026/12/draft-poster.jpg' },
        ],
        createdAt: new Date().toISOString(),
      },
      assistantMessage: { id: 'a1', role: 'assistant', text: 'ok', createdAt: new Date().toISOString() },
    });

    // Round 1: Delete draft -> draft-only & poster deleted, shared.jpg MUST survive
    assert.equal(await draftsRepo.deleteDraftSession('sess_gc_1'), true);
    assert.equal(await exists(files.draftOnlyImg), false, 'Draft-exclusive media must be deleted');
    assert.equal(await exists(files.draftOnlyPoster), false, 'Draft video poster must be deleted');
    assert.equal(await exists(files.shared), true, 'Shared media referenced by published post must NOT be deleted');

    // Round 2 (N=2): Update post removing post-extra.jpg & og-1.png -> both deleted, shared & inline survive
    await postsRepo.updatePostOnDisk('gc-post-1', {
      media: [{ type: 'image', src: '/media/2026/12/shared.jpg' }],
      linkCards: [],
    });
    assert.equal(await exists(files.postExtraImg), false, 'Removed post media must be deleted');
    assert.equal(await exists(files.ogCover), false, 'Removed OG cover must be deleted');
    assert.equal(await exists(files.shared), true);
    assert.equal(await exists(files.postInlineImg), true);

    // Final: Delete post -> remaining shared.jpg and post-inline.jpg now have 0 refs and must be deleted
    assert.equal(await postsRepo.deletePostOnDisk('gc-post-1'), true);
    assert.equal(await exists(files.shared), false, 'Previously shared media must be deleted once last post is removed');
    assert.equal(await exists(files.postInlineImg), false, 'Inline markdown media must be deleted with post');
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Access Control (N=2): openDirectToTimeline toggles and persists cleanly without clobbering mode or indexing', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-access-direct-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  try {
    const repo = await import('../src/lib/storage/access-mode-repo');
    await repo.setAccessMode('open');
    const initState = await repo.getAccessControlState();
    assert.equal(initState.openDirectToTimeline, false);

    // Round 1: enable direct timeline
    const r1 = await repo.setOpenDirectToTimeline(true);
    assert.equal(r1.mode, 'open');
    assert.equal(r1.openDirectToTimeline, true);

    // Round 2 (N=2): toggle search indexing -> openDirectToTimeline MUST stay true
    const r2 = await repo.setAllowSearchIndexing(true);
    assert.equal(r2.allowSearchIndexing, true);
    assert.equal(r2.openDirectToTimeline, true);

    // Disable back
    const r3 = await repo.setOpenDirectToTimeline(false);
    assert.equal(r3.openDirectToTimeline, false);
    assert.equal(r3.allowSearchIndexing, true);
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Slash commands: only match at beginning of input, never mid-sentence', async () => {
  const { matchLeadingSlashQuery, matchExactLeadingSlashCommand } = await import('../src/scripts/studio-slash-commands');
  assert.equal(matchLeadingSlashQuery('/')?.length, 3);
  assert.deepEqual(matchLeadingSlashQuery('/n')?.map((x) => x.command), ['/new']);
  assert.deepEqual(matchLeadingSlashQuery('/dr')?.map((x) => x.command), ['/drop']);
  assert.equal(matchLeadingSlashQuery('文字中间包含 /new 不算'), null);
  assert.equal(matchLeadingSlashQuery('关于 /drop 的讨论'), null);
  assert.equal(matchLeadingSlashQuery('/new extra text'), null);
  assert.equal(matchExactLeadingSlashCommand('/new'), '/new');
  assert.equal(matchExactLeadingSlashCommand('/drop'), '/drop');
  assert.equal(matchExactLeadingSlashCommand('请执行 /new'), null);
});

test('Post delete cleanup (N=2): deletePublishedSessionsForSlug removes matching published sessions only', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-pub-sess-gc-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  try {
    const repo = await import('../src/lib/storage/draft-sessions-repo');
    await repo.markDraftSessionPublished('sess_pub_a', {
      slug: 'post-a',
      url: '/post/post-a',
      visibility: 'public',
      isUpdate: false,
      publishedAt: new Date().toISOString(),
    });
    await repo.markDraftSessionPublished('sess_pub_b', {
      slug: 'post-b',
      url: '/post/post-b',
      visibility: 'public',
      isUpdate: false,
      publishedAt: new Date().toISOString(),
    });

    // Round 1: delete post-a -> only sess_pub_a removed
    const removed1 = await repo.deletePublishedSessionsForSlug('post-a');
    assert.equal(removed1, 1);
    assert.equal(await repo.draftSessionExists('sess_pub_a'), false);
    assert.equal(await repo.draftSessionExists('sess_pub_b'), true);

    // Round 2 (N=2): delete post-b -> sess_pub_b removed cleanly
    const removed2 = await repo.deletePublishedSessionsForSlug('post-b');
    assert.equal(removed2, 1);
    assert.equal(await repo.draftSessionExists('sess_pub_b'), false);
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Studio visual preview renders all 24 Markdown prose tags with CSS classes', async () => {
  const { renderClientProseMarkdown } = await import('../src/scripts/studio-prose-markdown');
  const sample = [
    '## 二级标题',
    '### 三级标题',
    '#### 四级标题',
    '正文含 **加粗**、*斜体*、~~删除~~、==高亮==、++下划线++、`行内代码`、<kbd>⌘K</kbd>、CO<sub>2</sub>、10<sup>2</sup>、[外链](https://example.com)[^1]。',
    '- 无序一\n- [x] 已完成任务\n- [ ] 待办任务',
    '1. 有序首项\n2. 有序次项',
    '> 普通引用段落',
    '> [!TIP] 提示\n> 呼出块正文',
    '```ts\nconst x = 1;\n```',
    '| 列一 | 列二 |\n| --- | :---: |\n| A | B |',
    '---',
    '<details><summary>展开</summary>\n\n折叠内容\n</details>',
    '![图注](/media/demo.jpg)',
    '[^1]: 脚注说明',
  ].join('\n\n');
  const html = renderClientProseMarkdown(sample);
  for (const token of [
    'class="prose-h2"', '<h3', '<h4', '<strong>加粗</strong>', '<em>斜体</em>', '<del>删除</del>',
    'class="prose-mark"', 'class="prose-underline"', '<code>行内代码</code>', '<kbd>⌘K</kbd>',
    '<sub>2</sub>', '<sup>2</sup>', 'https://example.com', 'class="prose-task-list"', 'class="prose-task-item is-checked"',
    '<ol>', '<blockquote>', 'class="prose-callout prose-callout-tip"', 'class="prose-code-card"',
    'class="prose-table-wrap"', '<hr', 'class="prose-details"', 'class="prose-figure"', 'class="prose-footnotes"',
  ]) {
    assert.ok(html.includes(token), `expected rendered preview HTML to include ${token}`);
  }
});

test('Media GC (N=2): deletes companion .thumb.webp alongside original on post/image delete while protecting shared thumbs', async () => {
  const prevDir = process.env.DATA_DIR;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-webp-gc-'));
  process.env.DATA_DIR = tmpDir;
  try {
    const { createPostOnDisk, updatePostOnDisk, deletePostOnDisk } = await import('../src/lib/storage/posts-repo');
    const mediaDir = path.join(tmpDir, 'media', '2026', '12');
    await fs.mkdir(mediaDir, { recursive: true });

    const mkImgPair = async (name: string) => {
      const origAbs = path.join(mediaDir, name);
      const thumbAbs = path.join(mediaDir, `${name}.thumb.webp`);
      await fs.writeFile(origAbs, Buffer.from('fake-orig-' + name));
      await fs.writeFile(thumbAbs, Buffer.from('fake-webp-' + name));
      return {
        origAbs,
        thumbAbs,
        src: `/media/2026/12/${name}`,
        thumbSrc: `/media/2026/12/${name}.thumb.webp`,
      };
    };

    const img1 = await mkImgPair('solo-1.jpg');
    const img2 = await mkImgPair('solo-2.jpg');
    const shared = await mkImgPair('shared.jpg');

    const exists = async (p: string) =>
      fs.access(p).then(() => true).catch(() => false);

    // Create 2 posts: postA has solo-1 + solo-2 + shared; postB shares shared.jpg
    const postA = await createPostOnDisk({
      slug: 'post-webp-a',
      skill: 'moment',
      title: 'Post A',
      markdown: 'Body A',
      tags: ['daily'],
      media: [
        { type: 'image', src: img1.src, thumbSrc: img1.thumbSrc },
        { type: 'image', src: img2.src, thumbSrc: img2.thumbSrc },
        { type: 'image', src: shared.src, thumbSrc: shared.thumbSrc },
      ],
    });
    await createPostOnDisk({
      slug: 'post-webp-b',
      skill: 'moment',
      title: 'Post B',
      markdown: 'Body B',
      tags: ['daily'],
      media: [{ type: 'image', src: shared.src, thumbSrc: shared.thumbSrc }],
    });

    // N=1: Remove img1 from postA via edit -> BOTH solo-1.jpg and solo-1.jpg.thumb.webp must be deleted
    await updatePostOnDisk(postA.slug, {
      media: [
        { type: 'image', src: img2.src, thumbSrc: img2.thumbSrc },
        { type: 'image', src: shared.src, thumbSrc: shared.thumbSrc },
      ],
    });
    assert.equal(await exists(img1.origAbs), false, 'Removed image original must be deleted');
    assert.equal(await exists(img1.thumbAbs), false, 'Removed image .thumb.webp must be deleted');
    assert.equal(await exists(img2.thumbAbs), true, 'Remaining image .thumb.webp must stay');
    assert.equal(await exists(shared.thumbAbs), true, 'Shared image .thumb.webp must stay');

    // N=2: Delete postA -> solo-2 + solo-2.thumb.webp deleted, shared + shared.thumb.webp STILL protected by postB
    await deletePostOnDisk(postA.slug);
    assert.equal(await exists(img2.origAbs), false, 'Deleted post image original must be deleted');
    assert.equal(await exists(img2.thumbAbs), false, 'Deleted post image .thumb.webp must be deleted');
    assert.equal(await exists(shared.origAbs), true, 'Shared image original must be protected by postB');
    assert.equal(await exists(shared.thumbAbs), true, 'Shared image .thumb.webp must be protected by postB');
  } finally {
    if (prevDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Video embed parser: resolves YouTube, Bilibili, and Vimeo URLs safely and ignores regular links', async () => {
  const { parseVideoEmbed } = await import('../src/lib/video-embed');

  const yt1 = parseVideoEmbed('https://www.youtube.com/watch?v=zKrI_YpcT1g');
  assert.equal(yt1?.provider, 'youtube');
  assert.equal(yt1?.videoId, 'zKrI_YpcT1g');
  assert.ok(yt1?.embedUrl.startsWith('https://www.youtube-nocookie.com/embed/zKrI_YpcT1g'));

  const yt2 = parseVideoEmbed('https://youtu.be/dQw4w9WgXcQ?t=42');
  assert.equal(yt2?.provider, 'youtube');
  assert.equal(yt2?.videoId, 'dQw4w9WgXcQ');

  const yt3 = parseVideoEmbed('https://youtube.com/shorts/abcdefghijk');
  assert.equal(yt3?.provider, 'youtube');
  assert.equal(yt3?.videoId, 'abcdefghijk');

  const bili = parseVideoEmbed('https://www.bilibili.com/video/BV1xx411c7mD/?p=1');
  assert.equal(bili?.provider, 'bilibili');
  assert.equal(bili?.videoId, 'BV1xx411c7mD');
  assert.ok(bili?.embedUrl.includes('player.bilibili.com/player.html?bvid=BV1xx411c7mD'));

  const vimeo = parseVideoEmbed('https://vimeo.com/123456789');
  assert.equal(vimeo?.provider, 'vimeo');
  assert.equal(vimeo?.videoId, '123456789');

  assert.equal(parseVideoEmbed('https://vectorwire.ai/article/nvidia-frontier'), null);
  assert.equal(parseVideoEmbed('javascript:alert(1)'), null);
  assert.equal(parseVideoEmbed(''), null);
});

test('Slash command /raw: parses leading /raw prefix and injects rawMode proofread/format override into system prompt', async () => {
  const { matchLeadingSlashQuery, parseLeadingRawCommand } = await import('../src/scripts/studio-slash-commands');
  const { composeStudioSystemPrompt } = await import('../src/lib/agent/draft-guard');

  const matches = matchLeadingSlashQuery('/r');
  assert.ok(matches && matches.some((m) => m.command === '/raw'));
  assert.equal(matchLeadingSlashQuery('hello /raw'), null);

  const p1 = parseLeadingRawCommand('/raw 今天去公园散步，写了点想法');
  assert.equal(p1.isRaw, true);
  assert.equal(p1.content, '今天去公园散步，写了点想法');

  const p2 = parseLeadingRawCommand('/raw');
  assert.equal(p2.isRaw, true);
  assert.equal(p2.content, '');

  const p3 = parseLeadingRawCommand('普通随想 /raw 不触发');
  assert.equal(p3.isRaw, false);

  const sysPrompt = composeStudioSystemPrompt({
    systemPrompt: 'Base',
    locale: 'en',
    rawMode: true,
    skills: [],
    activeTags: [],
    targetVersion: 'v1',
  });
  assert.ok(sysPrompt.includes('/raw 保留原文校对排版模式'));
  assert.ok(sysPrompt.includes('++下划线++'));
  assert.ok(sysPrompt.includes('==高亮=='));
});

test('Markdown images omit auto figcaption from alt and only render figcaption for explicit title (server + client)', async () => {
  const { renderProseMarkdown } = await import('../src/lib/markdown-prose');
  const { renderClientProseMarkdown } = await import('../src/scripts/studio-prose-markdown');

  const md = [
    '![AI 看图说话描述](/media/2026/12/a.jpg)',
    '![](/media/2026/12/b.jpg)',
    '![无障碍描述](/media/2026/12/c.jpg "作者指定的图注")',
  ].join('\n\n');

  for (const [label, html] of [
    ['server', renderProseMarkdown(md)],
    ['client', renderClientProseMarkdown(md)],
  ] as const) {
    assert.ok(html.includes('src="/media/2026/12/a.jpg"'), `${label}: image a present`);
    assert.ok(html.includes('src="/media/2026/12/b.jpg"'), `${label}: image b present`);
    assert.ok(html.includes('src="/media/2026/12/c.jpg"'), `${label}: image c present`);
    assert.ok(!html.includes('<figcaption>AI 看图说话描述</figcaption>'), `${label}: alt must NOT become figcaption`);
    assert.ok(html.includes('<figcaption>作者指定的图注</figcaption>'), `${label}: explicit title must become figcaption`);
    assert.ok(!html.includes('title="作者指定的图注"'), `${label}: title attribute stripped after lifting to figcaption`);
    const figCount = (html.match(/<figure class="prose-figure">/g) || []).length;
    assert.equal(figCount, 3, `${label}: all standalone images keep prose-figure wrapper`);
  }
});

test('Empty-media prompt distinguishes initial vs follow-up turn and system prompt enforces media preservation & no auto-caption', async () => {
  const { resolveEmptyMediaUserPrompt, composeStudioSystemPrompt } = await import('../src/lib/agent/draft-guard');

  const initialZh = resolveEmptyMediaUserPrompt({ hasPreviousDraft: false, locale: 'zh-CN' });
  const followUpZh = resolveEmptyMediaUserPrompt({ hasPreviousDraft: true, locale: 'zh-CN' });
  assert.ok(initialZh.includes('简短记录'));
  assert.ok(followUpZh.includes('融入当前草稿') && followUpZh.includes('不要清空'));

  const followUpEn = resolveEmptyMediaUserPrompt({ hasPreviousDraft: true, locale: 'en' });
  assert.ok(followUpEn.includes('preserving the existing body'));

  const sysPrompt = composeStudioSystemPrompt({
    systemPrompt: 'Base',
    locale: 'zh-CN',
    skills: [],
    activeTags: [],
    targetVersion: 'v2',
  });
  assert.ok(sysPrompt.includes('已有草稿时续传素材'));
  assert.ok(sysPrompt.includes('正文插图默认不写图注'));
});

test('hasInlineImageInMarkdown detects inline markdown/html images to prevent duplicate article cover-top', async () => {
  const { hasInlineImageInMarkdown } = await import('../src/lib/markdown');
  assert.equal(hasInlineImageInMarkdown('纯文字长文段落，没有插图。', [{ src: '/media/2026/12/cover.jpg' }]), false);
  assert.equal(
    hasInlineImageInMarkdown('开篇一段。\n\n![](/media/2026/12/cover.jpg)\n\n正文继续。', [
      { src: '/media/2026/12/cover.jpg' },
    ]),
    true
  );
  assert.equal(
    hasInlineImageInMarkdown('开篇一段。\n\n![](/media/2026/12/other-inline.jpg)', [
      { src: '/media/2026/12/cover.jpg' },
    ]),
    true
  );
  assert.equal(
    hasInlineImageInMarkdown('<figure><img src="/media/2026/12/a.png" /></figure>', []),
    true
  );
});
