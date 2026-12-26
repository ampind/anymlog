import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('Skills reset (N=2): resetSkillToDefault & resetAllSkillsToFactoryDefault restore built-in templates cleanly', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anymlog-skills-reset-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  try {
    const repo = await import('../src/lib/storage/skills-repo');
    const defaults = await import('../src/lib/storage/default-skills');

    // Start from factory defaults (Round 1)
    const initial = await repo.resetAllSkillsToFactoryDefault();
    assert.equal(initial.length, defaults.DEFAULT_SKILL_TEMPLATES.length);

    // Mutate moment.md and add a custom skill
    await repo.saveSkillMarkdown(
      `---\nname: 改坏的短图文\nslug: moment\nsubtitle: 测试\ndescription: 被改写\n---\n\n# 自定义\n`,
      'moment'
    );
    await repo.saveSkillMarkdown(
      `---\nname: 临时自定义\nslug: custom-temp\nsubtitle: 自定义\ndescription: 临时测试\n---\n\n# 临时\n`
    );

    // Single reset restores moment.md while keeping custom-temp.md intact
    const restoredOne = await repo.resetSkillToDefault('moment');
    assert.equal(restoredOne.name, '短图文');
    const afterOne = await repo.loadAllSkillsFromDisk();
    assert.ok(afterOne.some((s) => s.slug === 'custom-temp'));
    assert.equal(afterOne.find((s) => s.slug === 'moment')?.name, '短图文');

    // Non-built-in slug must reject single reset
    await assert.rejects(() => repo.resetSkillToDefault('custom-temp'), /不是内置默认分类 Skill/);

    // Round 2 (N=2): Factory reset removes custom-temp.md and restores exact 6 defaults
    await repo.saveSkillMarkdown(
      `---\nname: 二次篡改\nslug: article\nsubtitle: 测试\ndescription: 改写\n---\n\n# 改写\n`,
      'article'
    );
    const factory = await repo.resetAllSkillsToFactoryDefault();
    assert.equal(factory.length, 6);
    assert.equal(factory.some((s) => s.slug === 'custom-temp'), false);
    assert.equal(factory.find((s) => s.slug === 'article')?.name, '深度长文');
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
