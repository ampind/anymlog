import type { APIRoute } from 'astro';
import { indexEngine } from '../../../lib/storage/index-engine';
import { getSiteConfig } from '../../../lib/storage/site-config-repo';
import {
  deleteSkillBySlug,
  getBuiltInSkillSlugs,
  resetAllSkillsToFactoryDefault,
  resetSkillToDefault,
  saveSkillMarkdown,
} from '../../../lib/storage/skills-repo';

export const GET: APIRoute = async () => {
  const skills = await indexEngine.getSkills();
  return Response.json({ ok: true, skills, builtInSlugs: getBuiltInSkillSlugs() });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      content?: string;
      previousSlug?: string;
    };
    if (!body.content?.trim()) {
      return Response.json({ ok: false, error: 'SKILL.md 内容不能为空' }, { status: 400 });
    }
    const saved = await saveSkillMarkdown(body.content, body.previousSlug);
    await indexEngine.rebuildAll();
    const skills = await indexEngine.getSkills();
    return Response.json({ ok: true, saved, skills, builtInSlugs: getBuiltInSkillSlugs() });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '保存分类 Skill 失败' },
      { status: 400 }
    );
  }
};

export const PUT: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      action?: 'reset-one' | 'reset-all';
      slug?: string;
    };
    const site = await getSiteConfig();
    if (body.action === 'reset-all') {
      await resetAllSkillsToFactoryDefault(site.locale);
      await indexEngine.rebuildAll();
      const skills = await indexEngine.getSkills();
      return Response.json({ ok: true, skills, builtInSlugs: getBuiltInSkillSlugs() });
    }
    if (body.action === 'reset-one' && body.slug) {
      const saved = await resetSkillToDefault(body.slug, site.locale);
      await indexEngine.rebuildAll();
      const skills = await indexEngine.getSkills();
      return Response.json({ ok: true, skills, builtInSlugs: getBuiltInSkillSlugs() });
    }
    return Response.json({ ok: false, error: '不支持的重置操作' }, { status: 400 });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '重置分类 Skill 失败' },
      { status: 400 }
    );
  }
};

export const DELETE: APIRoute = async ({ url }) => {
  const slug = url.searchParams.get('slug') || '';
  if (!slug) {
    return Response.json({ ok: false, error: '缺少 slug' }, { status: 400 });
  }
  try {
    await deleteSkillBySlug(slug);
    await indexEngine.rebuildAll();
    const skills = await indexEngine.getSkills();
    return Response.json({ ok: true, skills, builtInSlugs: getBuiltInSkillSlugs() });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '删除分类 Skill 失败' },
      { status: 400 }
    );
  }
};
