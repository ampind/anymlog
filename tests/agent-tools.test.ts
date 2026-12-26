import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Isolate test data directory before importing storage modules
const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mr-song-agent-tools-'));
process.env.DATA_DIR = tmpDir;
process.env.DISABLE_FS_WATCH = '1';

const {
  createCalculateTool,
  evaluateMathExpression,
  runDateCalculation,
} = await import('../src/lib/agent/calc-tools');
const {
  createBlogArchiveTools,
  readBlogPostForAgent,
  searchBlogPostsForAgent,
} = await import('../src/lib/agent/blog-tools');
const { indexEngine } = await import('../src/lib/storage/index-engine');
const { createPostOnDisk, toSiteDateParts } = await import('../src/lib/storage/posts-repo');

test.after(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

test('agent-001: calculate math evaluator supports safe expressions and rejects injection/overflow', async () => {
  assert.equal(evaluateMathExpression('(1280 - 960) / 960 * 100'), 33.3333333333);
  assert.equal(evaluateMathExpression('round((1280 - 960) / 960 * 100, 2)'), 33.33);
  assert.equal(evaluateMathExpression('200 * 15%'), 30);
  assert.equal(evaluateMathExpression('2^10 + sqrt(81) - min(3, 7, 1)'), 1032);
  assert.equal(evaluateMathExpression('12 × (5 ÷ 2) + -4'), 26);

  assert.throws(() => evaluateMathExpression('1 / 0'), /除数不能为 0/);
  assert.throws(() => evaluateMathExpression('2^5000'), /指数绝对值不能超过 1000/);
  assert.throws(() => evaluateMathExpression('process.exit(1)'), /不支持的函数|不支持的字符/);
  assert.throws(() => evaluateMathExpression('1+'.repeat(200)), /表达式过长/);

  const tool = createCalculateTool({ onStatus: () => {} });
  const okRes = await tool.execute('c1', { mode: 'math', expression: 'round(18.6 * 15%, 2)' });
  assert.equal(okRes.isError, undefined);
  assert.ok((okRes.content[0] as { text: string }).text.includes('2.79'));

  const errRes = await tool.execute('c2', { mode: 'math', expression: '10 / 0' });
  assert.equal(errRes.isError, true);
});

test('agent-001: calculate date helper handles multi-timezone now, leap-year diff, offset & invalid date', () => {
  const fixedNow = new Date('2026-12-25T04:00:00.000Z'); // UTC 04:00 -> Shanghai 12:00 (Fri), New York 23:00 Dec 24 (Thu)
  const shText = runDateCalculation({ mode: 'now', now: fixedNow, timeZone: 'Asia/Shanghai' });
  assert.ok(shText.includes('Asia/Shanghai'));
  assert.ok(shText.includes('2026-12-25 12:00'));
  assert.ok(shText.includes('星期五'));

  const nyText = runDateCalculation({ mode: 'now', now: fixedNow, timeZone: 'America/New_York' });
  assert.ok(nyText.includes('America/New_York'));
  assert.ok(nyText.includes('2026-12-24 23:00'));
  assert.ok(nyText.includes('星期四'));

  assert.throws(
    () => runDateCalculation({ mode: 'now', now: fixedNow, timeZone: 'Invalid/Zone' }),
    /无效的 IANA 时区/
  );

  // Verify global toSiteDateParts dynamically follows process.env.TZ
  const prevTz = process.env.TZ;
  try {
    process.env.TZ = 'America/New_York';
    const nyParts = toSiteDateParts(fixedNow.toISOString());
    assert.equal(`${nyParts.year}-${nyParts.month}-${nyParts.day} ${nyParts.hour}:${nyParts.minute}`, '2026-12-24 23:00');
    process.env.TZ = 'Asia/Tokyo';
    const jpParts = toSiteDateParts(fixedNow.toISOString());
    assert.equal(`${jpParts.year}-${jpParts.month}-${jpParts.day} ${jpParts.hour}:${jpParts.minute}`, '2026-12-25 13:00');
  } finally {
    if (prevTz === undefined) delete process.env.TZ;
    else process.env.TZ = prevTz;
  }

  const leapDiff = runDateCalculation({
    mode: 'diff',
    dateA: '2024-02-28',
    dateB: '2024-03-01',
    now: fixedNow,
  });
  assert.ok(leapDiff.includes('相差 2 天'));

  const offsetText = runDateCalculation({
    mode: 'offset',
    dateA: '2026-12-25',
    offsetDays: 7,
    now: fixedNow,
  });
  assert.ok(offsetText.includes('2027-01-01（星期五）'));

  assert.throws(
    () => runDateCalculation({ mode: 'diff', dateA: '2026-02-30', dateB: '2026-03-01' }),
    /不存在的日期/
  );
});

test('agent-001: search_posts & read_post retrieve public/private posts cleanly (N=2)', async () => {
  await indexEngine.rebuildAll();

  const p1 = await createPostOnDisk({
    skill: 'article',
    visibility: 'public',
    title: '西湖冬日喝茶记',
    tags: ['茶事', '杭州'],
    excerpt: '龙井问茶的一段冬日闲记',
    markdown: '冬日微寒，在龙井村口喝了一盏明前龙井，窗外竹影摇曳。',
  });
  const p2 = await createPostOnDisk({
    skill: 'moment',
    visibility: 'private',
    title: '私密年度复盘草记',
    tags: ['复盘'],
    excerpt: '仅自己可见的年末复盘笔记',
    markdown: '今年共读完 24 本书，保持写作节奏。',
  });
  await indexEngine.rebuildAll();

  const hitsAll = await searchBlogPostsForAgent({ query: '龙井' });
  assert.ok(hitsAll.some((h) => h.slug === p1.slug));

  const hitsPrivate = await searchBlogPostsForAgent({ visibility: 'private', tag: '复盘' });
  assert.equal(hitsPrivate.length, 1);
  assert.equal(hitsPrivate[0].slug, p2.slug);

  const read1 = await readBlogPostForAgent(p1.slug);
  assert.equal(read1.found, true);
  assert.ok(read1.text.includes('龙井村口喝了一盏明前龙井'));

  const read2 = await readBlogPostForAgent(p2.slug);
  assert.equal(read2.found, true);
  assert.ok(read2.text.includes('仅作者私密可见'));

  const tools = createBlogArchiveTools({ onStatus: () => {} });
  const readTool = tools.find((t) => t.name === 'read_post')!;
  const missing = await readTool.execute('r_missing', { slug: 'non-existent-slug-xyz' });
  assert.equal(missing.isError, true);
});
