import crypto from 'node:crypto';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type } from '@sinclair/typebox';
import { serializePostMarkdown, toShanghaiDateParts } from '../storage/posts-repo';
import type { DraftSessionData, DraftVersion, PostMediaItem, PostVisibility } from '../storage/types';
import { verifyDraftRelatedSlugs } from './related-prep';

export function buildDraftVersionObject(params: {
  version: string;
  skill: string;
  visibility?: PostVisibility;
  title?: string;
  excerpt?: string;
  location?: string;
  quoteSource?: string;
  tags: string[];
  related?: string[];
  media: PostMediaItem[];
  markdown: string;
  editingSlug?: string | null;
}): DraftVersion {
  const nowIso = new Date().toISOString();
  const { year, month, day, hour, minute } = toShanghaiDateParts(nowIso);
  const slugPreview =
    params.editingSlug ||
    `${params.skill}-${month}${day}-${hour}${minute}-${crypto.randomBytes(2).toString('hex')}`;
  const visibility: PostVisibility = params.visibility === 'private' ? 'private' : 'public';

  const rawMarkdownFile = serializePostMarkdown({
    id: `${year}${month}${day}-${params.version}`,
    slug: slugPreview,
    skill: params.skill,
    visibility,
    createdAt: nowIso,
    updatedAt: nowIso,
    tags: params.tags.length > 0 ? params.tags : ['日常'],
    title: params.title,
    excerpt: params.excerpt,
    location: params.location,
    quoteSource: params.quoteSource,
    related: params.related,
    media: params.media,
    markdown: params.markdown,
  });

  return {
    version: params.version, skill: params.skill, visibility,
    ...(params.title ? { title: params.title } : {}),
    ...(params.excerpt ? { excerpt: params.excerpt } : {}),
    ...(params.location ? { location: params.location } : {}),
    ...(params.quoteSource ? { quoteSource: params.quoteSource } : {}),
    tags: params.tags.length > 0 ? params.tags : ['日常'],
    ...(params.related && params.related.length > 0 ? { related: params.related } : {}),
    media: params.media, markdown: params.markdown, rawMarkdownFile, createdAt: nowIso,
  };
}

export interface DraftTextPatchInput {
  oldString: string;
  newString: string;
  replaceAll?: boolean;
}

export interface DraftTextPatchResult {
  ok: boolean;
  markdown?: string;
  replacements?: number;
  error?: string;
}

/**
 * Performs an exact find-and-replace patch on draft Markdown.
 * Rejects ambiguous multi-match replacements unless `replaceAll` is explicitly true.
 */
export function applyDraftTextPatch(
  sourceMarkdown: string,
  input: DraftTextPatchInput
): DraftTextPatchResult {
  const source = String(sourceMarkdown || '');
  const oldStr = String(input.oldString || '');
  const newStr = String(input.newString ?? '');

  if (!oldStr) {
    return {
      ok: false,
      error: 'old_string 不能为空；若仅修改标题/标签/可见性请直接传入对应字段，若需全文重写请调用 emit_draft。',
    };
  }

  let matchCount = 0;
  let idx = source.indexOf(oldStr);
  while (idx !== -1) {
    matchCount += 1;
    idx = source.indexOf(oldStr, idx + oldStr.length);
  }

  if (matchCount === 0) {
    return {
      ok: false,
      error:
        '未在当前最新草稿中找到完全匹配的 old_string。请核对【当前最新草稿】原文（含标点与换行）并携带 2~3 行上下文重试，或改用 emit_draft 重新生成。',
    };
  }

  if (matchCount > 1 && !input.replaceAll) {
    return {
      ok: false,
      error: `old_string 在草稿中命中了 ${matchCount} 处，无法确定替换哪一处。请补充更多前后文使 old_string 唯一，或将 replace_all 设为 true。`,
    };
  }

  const updated = input.replaceAll
    ? source.split(oldStr).join(newStr)
    : source.replace(oldStr, () => newStr);

  return {
    ok: true,
    markdown: updated,
    replacements: input.replaceAll ? matchCount : 1,
  };
}

/**
 * Reconstructs compact multi-turn history: older turns only carry brief draft metadata
 * while only the single latest draft (including manual user edits) is injected in full.
 */
export function buildCompactHistoryMessages(params: {
  session: DraftSessionData;
  model: { api: any; provider: string; id: string };
}): Array<any> {
  const { session, model } = params;
  const latestVer = session.latestVersion;
  let injectedLatest = false;

  const history = session.messages.slice(0, -1).flatMap((m) => {
    if (m.role === 'user') {
      return [{ role: 'user' as const, content: m.text, timestamp: new Date(m.createdAt).getTime() }];
    }
    const d = m.draftVersion ? session.drafts[m.draftVersion] : undefined;
    let draftNote = '';
    if (d) {
      if (m.draftVersion === latestVer) {
        injectedLatest = true;
        draftNote = `\n\n[当前最新草稿 ${d.version}（唯一正文基准，已包含作者手动编辑；局部修改请优先调用 patch_draft）：\nskill=${d.skill}, visibility=${d.visibility}${d.title ? `, title=${d.title}` : ''}, tags=${(d.tags || []).join(',')}\n---\n${d.markdown}\n---]`;
      } else {
        draftNote = `\n\n[历史草稿 ${d.version}：skill=${d.skill}${d.title ? `, title=${d.title}` : ''}（已被更新版本取代）]`;
      }
    }
    return [
      {
        role: 'assistant' as const,
        content: [{ type: 'text' as const, text: m.text + draftNote }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: 'stop' as const,
        timestamp: new Date(m.createdAt).getTime(),
      },
    ];
  });

  if (!injectedLatest && latestVer && session.drafts[latestVer]) {
    const d = session.drafts[latestVer];
    history.push({
      role: 'assistant' as const,
      content: [
        {
          type: 'text' as const,
          text: `[当前最新草稿 ${d.version}（唯一正文基准，已包含作者手动编辑；局部修改请优先调用 patch_draft）：\nskill=${d.skill}, visibility=${d.visibility}${d.title ? `, title=${d.title}` : ''}, tags=${(d.tags || []).join(',')}\n---\n${d.markdown}\n---]`,
        },
      ],
      api: model.api,
      provider: model.provider,
      model: model.id,
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
      stopReason: 'stop' as const,
      timestamp: Date.now(),
    });
  }

  return history;
}

export function createPatchDraftTool(opts: {
  baseDraft: DraftVersion;
  targetVersion: string;
  effectiveMedia: PostMediaItem[];
  editingSlug?: string | null;
  allSkills: Array<{ slug: string; name: string }>;
  ownerName: string;
  buildDraftVersionObject: (params: {
    version: string;
    skill: string;
    visibility?: PostVisibility;
    title?: string;
    excerpt?: string;
    location?: string;
    quoteSource?: string;
    tags: string[];
    related?: string[];
    media: PostMediaItem[];
    markdown: string;
    editingSlug?: string | null;
  }) => DraftVersion;
  onDraftReady: (draft: DraftVersion, skillLabel: string) => void;
}): AgentTool<any> {
  const patchDraftParams = Type.Object({
    old_string: Type.Optional(
      Type.String({
        description:
          '当前最新草稿正文中需要被替换的原样片段（建议带前后上下文确保唯一）；若只修改标题/标签/摘要/可见性可留空',
      })
    ),
    new_string: Type.Optional(
      Type.String({
        description: '替换后的新 Markdown 片段（与 old_string 搭配使用；传空字符串表示删除该片段）',
      })
    ),
    replace_all: Type.Optional(
      Type.Boolean({ description: '是否替换全部命中处（默认 false，仅替换唯一命中处）' })
    ),
    title: Type.Optional(Type.String({ description: '可选：更新标题（不传则保持原值）' })),
    excerpt: Type.Optional(Type.String({ description: '可选：更新摘要（不传则保持原值）' })),
    tags: Type.Optional(Type.Array(Type.String(), { description: '可选：更新标签数组（不传则保持原值）' })),
    visibility: Type.Optional(
      Type.Union([Type.Literal('public'), Type.Literal('private')], {
        description: '可选：切换公开/私密（不传则保持原值）',
      })
    ),
    related: Type.Optional(
      Type.Array(Type.String(), { description: '可选：更新关联旧帖 slug 列表（不传则保持原值）' })
    ),
    location: Type.Optional(Type.String({ description: '可选：更新落款地点' })),
    quoteSource: Type.Optional(Type.String({ description: '可选：更新引文出处书名' })),
  });

  return {
    name: 'patch_draft',
    label: '局部精准修改当前草稿',
    description:
      '基于当前最新草稿进行局部精准替换或元数据更新（严格保留未修改段落与作者手动精修内容）。已有草稿做局部调整时优先使用本工具。',
    parameters: patchDraftParams,
    async execute(_toolCallId, params) {
      let nextMarkdown = opts.baseDraft.markdown;
      let replacements = 0;

      if (typeof params.old_string === 'string' && params.old_string.length > 0) {
        const res = applyDraftTextPatch(nextMarkdown, {
          oldString: params.old_string,
          newString: params.new_string ?? '',
          replaceAll: params.replace_all,
        });
        if (!res.ok || typeof res.markdown !== 'string') {
          return {
            content: [{ type: 'text', text: res.error || '局部替换失败' }],
            details: { error: res.error },
            isError: true,
          };
        }
        nextMarkdown = res.markdown;
        replacements = res.replacements || 1;
      }

      const nextTitle = params.title !== undefined ? params.title : opts.baseDraft.title;
      const updatedMedia = opts.effectiveMedia.map((m) =>
        m.type === 'audio' && nextTitle ? { ...m, title: nextTitle } : m
      );
      const nextTags =
        Array.isArray(params.tags) && params.tags.length > 0
          ? params.tags.map((t: string) => String(t).replace(/^#+/, '').trim()).filter(Boolean)
          : opts.baseDraft.tags;
      const verifiedRelated =
        params.related !== undefined
          ? await verifyDraftRelatedSlugs(params.related, opts.editingSlug)
          : opts.baseDraft.related;

      const draft = opts.buildDraftVersionObject({
        version: opts.targetVersion,
        skill: opts.baseDraft.skill,
        visibility:
          params.visibility === 'private'
            ? 'private'
            : params.visibility === 'public'
              ? 'public'
              : opts.baseDraft.visibility,
        title: nextTitle,
        excerpt: params.excerpt !== undefined ? params.excerpt : opts.baseDraft.excerpt,
        location: params.location !== undefined ? params.location : opts.baseDraft.location,
        quoteSource: params.quoteSource !== undefined ? params.quoteSource : opts.baseDraft.quoteSource,
        tags: nextTags.length > 0 ? nextTags : ['日常'],
        related: verifiedRelated,
        media: updatedMedia,
        markdown: nextMarkdown,
        editingSlug: opts.editingSlug,
      });

      const skillObj = opts.allSkills.find((s) => s.slug === draft.skill) || opts.allSkills[0];
      opts.onDraftReady(draft, `${skillObj?.slug || draft.skill}.md（${skillObj?.name || draft.skill}）`);

      return {
        content: [
          {
            type: 'text',
            text: `已局部更新草稿为 ${opts.targetVersion}（正文替换 ${replacements} 处，其余段落保持原样）。请用一两句简洁的话向 ${opts.ownerName} 汇报改动要点。`,
          },
        ],
        details: { version: opts.targetVersion, skill: draft.skill, replacements },
      };
    },
  };
}
