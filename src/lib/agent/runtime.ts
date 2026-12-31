import { Agent, type AgentTool } from '@earendil-works/pi-agent-core';
import {
  createModels,
  createProvider,
  type Model,
  type TextContent,
} from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { anthropicMessagesApi } from '@earendil-works/pi-ai/api/anthropic-messages.lazy';
import { googleGenerativeAIApi } from '@earendil-works/pi-ai/api/google-generative-ai.lazy';
import { Type } from '@sinclair/typebox';
import {
  getDraftSession,
  getLLMSettingsDecrypted,
  getSystemPrompt,
} from '../storage/config-repo';
import { commitAgentTurnToDraftSession } from '../storage/draft-sessions-repo';
import { indexEngine } from '../storage/index-engine';
import { getSiteConfig } from '../storage/site-config-repo';
import { prepareMultimodalImages } from './multimodal-prep';
import { buildCandidateRelatedContextBlock, verifyDraftRelatedSlugs } from './related-prep';
import {
  buildDraftRetryInstruction,
  composeStudioSystemPrompt,
  pickFallbackSkill,
  pickFallbackTags,
  resolveEmptyMediaUserPrompt,
  shouldRetryMissingDraft,
} from './draft-guard';
import { createFetchUrlTool, extractUrlsFromText, normalizeUrlForProvenance } from './fetch-tools';
import { createCalculateTool } from './calc-tools';
import { createBlogArchiveTools } from './blog-tools';
import { buildCompactHistoryMessages, buildDraftVersionObject, createPatchDraftTool } from './draft-patch';
import { getStyleMemory } from './style-memory';
import { collectSessionEffectiveMedia } from './session-media';
import type {
  DraftSessionData,
  DraftVersion,
  LLMSettingsDecrypted,
  PostMediaItem,
  PostVisibility,
} from '../storage/types';
import { runWebSearch } from './search-tools';
import {
  computeAttachmentSummaryChars,
  computeTaskMaxTokens,
  computeWebFetchMaxChars,
  parseContextTokens,
} from './token-budget';

export const MAX_AGENT_TURNS = 6;

function normalizeProviderBaseUrl(
  providerPreset: LLMSettingsDecrypted['provider'],
  rawBaseUrl: string
): { wireApi: 'openai-completions' | 'anthropic-messages' | 'google-generative-ai'; baseUrl: string } {
  let clean = rawBaseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) clean = clean.slice(0, -'/chat/completions'.length);
  if (providerPreset === 'custom_anthropic' || clean.includes('/anthropic')) {
    if (clean.endsWith('/v1/messages')) clean = clean.slice(0, -'/v1/messages'.length);
    if (clean.endsWith('/v1')) clean = clean.slice(0, -'/v1'.length);
    return { wireApi: 'anthropic-messages', baseUrl: clean || 'https://api.minimaxi.com/anthropic' };
  }
  if (providerPreset === 'google gemini' && clean.includes('generativelanguage.googleapis.com') && !clean.includes('/openai')) {
    return { wireApi: 'google-generative-ai', baseUrl: clean || 'https://generativelanguage.googleapis.com/v1beta' };
  }
  return { wireApi: 'openai-completions', baseUrl: clean || 'https://api.deepseek.com/v1' };
}

export function buildPiModelsAndTarget(settings: LLMSettingsDecrypted): {
  models: ReturnType<typeof createModels>;
  model: Model<any>;
} {
  const { wireApi, baseUrl } = normalizeProviderBaseUrl(settings.provider, settings.baseUrl);
  const contextWindow = parseContextTokens(settings.contextLength);
  const modelId = settings.modelName.trim() || 'gemini-3.8-flash';

  const modalities: Array<'text' | 'image'> = settings.multimodal.image || settings.multimodal.video
    ? ['text', 'image']
    : ['text'];

  const modelDef: Model<any> = {
    id: modelId,
    name: modelId,
    api: wireApi,
    provider: 'mrsong-configured',
    baseUrl,
    input: modalities,
    reasoning: false,
    contextWindow,
    maxTokens: computeTaskMaxTokens(contextWindow, 'chat'),
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  };

  const apiImpl =
    wireApi === 'anthropic-messages'
      ? anthropicMessagesApi()
      : wireApi === 'google-generative-ai'
        ? googleGenerativeAIApi()
        : openAICompletionsApi();

  const customProvider = createProvider({
    id: 'mrsong-configured',
    name: settings.provider,
    baseUrl,
    auth: {
      apiKey: {
        name: 'Configured Studio API Key',
        login: async () => ({ type: 'api_key', key: settings.apiKey }),
        resolve: async () =>
          settings.apiKey
            ? { auth: { apiKey: settings.apiKey }, source: 'data/config/llm.enc.json' }
            : undefined,
      },
    },
    models: [modelDef],
    api: apiImpl,
  });

  const models = createModels({
    identity: { attribution: null },
  });
  models.setProvider(customProvider);
  return { models, model: modelDef };
}

export async function testLLMConnection(override?: Partial<LLMSettingsDecrypted>): Promise<{
  latencyMs: number;
  replyPreview: string;
}> {
  const saved = await getLLMSettingsDecrypted();
  const targetProvider = override?.provider || saved.provider;
  const savedKeyForProvider = saved.providerApiKeys[targetProvider] || saved.apiKey;
  const merged: LLMSettingsDecrypted = {
    ...saved,
    ...override,
    provider: targetProvider,
    apiKey:
      override?.apiKey && !override.apiKey.includes('••••')
        ? override.apiKey
        : savedKeyForProvider,
  };
  if (!merged.apiKey) {
    throw new Error('请先填写有效的 API Key');
  }

  const { models, model } = buildPiModelsAndTarget(merged);
  const start = performance.now();
  const msg = await models.completeSimple(
    model,
    {
      systemPrompt: '只回复“连接成功”四个字。',
      messages: [{ role: 'user', content: '测试连接', timestamp: Date.now() }],
    },
    { maxTokens: computeTaskMaxTokens(model.contextWindow, 'ping'), timeoutMs: 25000 }
  );

  if (msg.stopReason === 'error') {
    throw new Error(msg.errorMessage || '模型服务连接返回异常');
  }

  const text = msg.content
    .filter((c): c is TextContent => c.type === 'text')
    .map((c) => c.text)
    .join('')
    .trim();

  return {
    latencyMs: Math.round(performance.now() - start),
    replyPreview: text.slice(0, 32) || '连通正常',
  };
}

export interface AgentStreamCallbacks {
  onDelta: (textDelta: string) => void;
  onStatus: (statusText: string) => void;
  onDraftEmitted: (draft: DraftVersion, skillName: string) => void;
}

/**
 * Runs a conversational turn in the Studio Publishing Workbench.
 * Powered by `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai`.
 * Also includes a graceful offline/unconfigured fallback drafter if the user hasn't entered an LLM API Key yet,
 * so the Studio UI and 1:1 preview drawer remain immediately testable out-of-the-box!
 */
export async function runStudioPublishingTurn(input: {
  sessionId: string;
  userText: string;
  newMedia?: PostMediaItem[];
  editingSlug?: string | null;
  callbacks: AgentStreamCallbacks;
  signal?: AbortSignal;
}): Promise<{
  session: DraftSessionData;
  replyText: string;
  emittedDraft?: DraftVersion;
}> {
  const session = await getDraftSession(input.sessionId);
  if (input.editingSlug) {
    session.editingSlug = input.editingSlug;
  }

  // Collect cumulative media across this session (including prior turns before first draft)
  const previousDraft = session.latestVersion ? session.drafts[session.latestVersion] : undefined;
  const effectiveMedia = collectSessionEffectiveMedia(session, input.newMedia);

  const [settings, systemPrompt, allSkills, activeTags, siteCfg] = await Promise.all([
    getLLMSettingsDecrypted(),
    getSystemPrompt(),
    indexEngine.getSkills(),
    indexEngine.getActiveTags({ includePrivate: true }),
    getSiteConfig(),
  ]);

  const rawUserText = String(input.userText || '').trim();
  const isEmptyMediaOnlyTurn = !rawUserText && effectiveMedia.length > 0;
  const resolvedUserText = isEmptyMediaOnlyTurn
    ? resolveEmptyMediaUserPrompt({
        hasPreviousDraft: Boolean(previousDraft),
        locale: siteCfg.locale,
      })
    : input.userText;

  const nextVerNum = Object.keys(session.drafts).length + 1;
  const targetVersion = `v${nextVerNum}`;

  const userMsg = {
    id: `msg_${Date.now()}_u`,
    role: 'user' as const,
    text: resolvedUserText,
    ...(input.newMedia && input.newMedia.length > 0 ? { media: input.newMedia } : {}),
    createdAt: new Date().toISOString(),
  };
  session.messages.push(userMsg);

  // Fallback local rule-based drafter when LLM API Key is not configured yet
  if (!settings.hasApiKey || !settings.apiKey) {
    const prevVisibility = previousDraft?.visibility || 'public';
    let nextVisibility: PostVisibility = prevVisibility;
    if (/私密|仅自己|不公开|自己看|独阅/.test(resolvedUserText)) {
      nextVisibility = 'private';
    } else if (/公开|共赏|故人可见/.test(resolvedUserText)) {
      nextVisibility = 'public';
    }

    const isVisibilityOnlyEdit =
      previousDraft &&
      resolvedUserText.length < 24 &&
      /私密|仅自己|不公开|自己看|独阅|公开|共赏|故人可见/.test(resolvedUserText);
    const isMediaAppendOnlyEdit = Boolean(previousDraft && isEmptyMediaOnlyTurn);
    const preservePreviousBody = Boolean(isVisibilityOnlyEdit || isMediaAppendOnlyEdit);

    const baseBody = preservePreviousBody ? previousDraft!.markdown : resolvedUserText.trim();
    const autoSkill = preservePreviousBody
      ? previousDraft!.skill
      : pickFallbackSkill(baseBody, effectiveMedia, allSkills.map((s) => s.slug));
    const skillObj = allSkills.find((s) => s.slug === autoSkill) || allSkills[0];
    const matchedTags = preservePreviousBody
      ? previousDraft!.tags
      : pickFallbackTags(baseBody, activeTags.map((t) => t.tag));
    const isArticle = autoSkill === 'article';
    const title = preservePreviousBody
      ? previousDraft!.title
      : isArticle
        ? baseBody.split(/[，。！？\n]/)[0]?.slice(0, 16) || '博客随笔'
        : autoSkill === 'audio'
          ? effectiveMedia.find((m) => m.type === 'audio')?.title || '语音记录'
          : undefined;

    const draft = buildDraftVersionObject({
      version: targetVersion,
      skill: autoSkill,
      visibility: nextVisibility,
      title,
      excerpt: preservePreviousBody ? previousDraft!.excerpt : isArticle ? baseBody.slice(0, 110) : undefined,
      tags: matchedTags,
      media: effectiveMedia,
      markdown: baseBody,
      editingSlug: session.editingSlug,
    });

    session.drafts[targetVersion] = draft;
    session.latestVersion = targetVersion;

    const visHint = isMediaAppendOnlyEdit
      ? '已保留原有草稿内容，并将新上传的素材补充至当前草稿。'
      : nextVisibility === 'private'
        ? '已按要求设为「私密」（仅管理员本人可见），不会出现在公开列表中。'
        : `已自动匹配 ${skillObj.slug}.md（${skillObj.name}），并关联标签 ${matchedTags.map((t) => `#${t}`).join(' ')}。`;
    const replyText = `（提示：当前尚未在「LLM 设置」中填入模型 API Key，已使用本地原稿模式为您编排格式）\n${visHint}`;
    input.callbacks.onDelta(replyText);
    input.callbacks.onDraftEmitted(draft, `${skillObj.slug}.md（${skillObj.name}）`);

    const assistantMsg = {
      id: `msg_${Date.now()}_a`,
      role: 'assistant' as const,
      text: replyText,
      draftVersion: targetVersion,
      skillUsed: skillObj.slug,
      createdAt: new Date().toISOString(),
    };
    const saved = await commitAgentTurnToDraftSession(input.sessionId, {
      editingSlug: session.editingSlug,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      emittedDraft: draft,
    });
    return { session: saved, replyText, emittedDraft: draft };
  }

  // Detect `/raw ` leading command (preserve original wording: typos + paragraphs + formatting only)
  const rawPrefixMatch = /^\/raw(?:\s+([\s\S]*))?$/i.exec((resolvedUserText || '').trim());
  const isRawMode = Boolean(rawPrefixMatch);
  const effectiveUserText = isRawMode ? (rawPrefixMatch?.[1] || '').trim() : resolvedUserText;

  // Build full Pi Agent with studio tools
  const { models, model } = buildPiModelsAndTarget(settings);
  const styleMemory = await getStyleMemory();
  const composedSystemPrompt = composeStudioSystemPrompt({
    systemPrompt,
    styleMemory,
    siteName: siteCfg.siteName,
    ownerName: siteCfg.ownerName,
    locale: siteCfg.locale,
    rawMode: isRawMode,
    skills: allSkills,
    activeTags,
    targetVersion,
  });

  let emittedDraft: DraftVersion | undefined;
  const searchQueriesUsed: string[] = [];

  const emitDraftParams = Type.Object({
    skill: Type.String({
      description: `选用的 Skill slug，必须是以下之一: ${allSkills.map((s) => s.slug).join(', ')}`,
    }),
    visibility: Type.Optional(
      Type.Union([Type.Literal('public'), Type.Literal('private')], {
        description: '可见范围：默认 "public"（公开可见）；当作者交代仅自己可见/设为私密时传 "private"',
      })
    ),
    markdown: Type.String({
      description: '润色后的纯净 Markdown 正文（短图文不加 # 标题；长文章正文内无需重复一级主标题）',
    }),
    tags: Type.Array(Type.String(), {
      description: '1~3 个标签名（不含 # 号）。严格优先复用【既有全站标签池】中的原标签，严禁造近义重复词（如已有读书则不可造阅读）',
    }),
    title: Type.Optional(
      Type.String({ description: '每篇都建议提供简短雅致标题（6~14字），列表页、详情页与关联阅读均会展示' })
    ),
    excerpt: Type.Optional(
      Type.String({ description: '一句话摘要（短图文 20~40 字用于站内检索；深度长文 100~130 字用于折叠摘要）' })
    ),
    related: Type.Optional(
      Type.Array(Type.String(), { description: '从【站内候选相关旧帖】中挑出确实相关的 slug（最多 4 个）；无相关则留空' })
    ),
    location: Type.Optional(
      Type.String({ description: '可选落款地点，如“写于杭州”' })
    ),
    quoteSource: Type.Optional(
      Type.String({ description: '仅读书摘录填写：引文出处书名，如“《江南草木图鉴》”' })
    ),
  });

  const emitDraftTool: AgentTool<typeof emitDraftParams> = {
    name: 'emit_draft',
    label: '生成博客预览草稿',
    description: '生成或更新当前对话的临时预览草稿卡片供作者在右侧抽屉 1:1 预览与发布',
    parameters: emitDraftParams,
    async execute(_toolCallId, params) {
      const validSkill =
        allSkills.find((s) => s.slug === params.skill)?.slug || allSkills[0]?.slug || 'moment';
      const skillObj = allSkills.find((s) => s.slug === validSkill) || allSkills[0];

      // Update audio title if audio media exists and title provided
      const updatedMedia = effectiveMedia.map((m) =>
        m.type === 'audio' && params.title ? { ...m, title: params.title } : m
      );

      const verifiedRelated = await verifyDraftRelatedSlugs(params.related, session.editingSlug);
      const draft = buildDraftVersionObject({
        version: targetVersion,
        skill: validSkill,
        visibility:
          params.visibility === 'private'
            ? 'private'
            : params.visibility === 'public'
              ? 'public'
              : previousDraft?.visibility || 'public',
        title: params.title,
        excerpt: params.excerpt,
        location: params.location,
        quoteSource: params.quoteSource,
        tags: (params.tags || ['日常']).map((t) => String(t).replace(/^#+/, '').trim()).filter(Boolean),
        related: verifiedRelated,
        media: updatedMedia,
        markdown: params.markdown,
        editingSlug: session.editingSlug,
      });

      emittedDraft = draft;
      session.drafts[targetVersion] = draft;
      session.latestVersion = targetVersion;
      input.callbacks.onDraftEmitted(draft, `${skillObj.slug}.md（${skillObj.name}）`);

      return {
        content: [
          {
            type: 'text',
            text: `草稿 ${targetVersion} 已成功生成并推送至右侧预览抽屉（skill=${validSkill}, tags=${draft.tags.join(',')}）。请用一两句简练温润的话向 ${siteCfg.ownerName} 汇报润色要点。`,
          },
        ],
        details: { version: targetVersion, skill: validSkill },
      };
    },
  };

  const allowedFetchUrls = new Set<string>();
  for (const m of session.messages) {
    if (m.role === 'user') {
      for (const u of extractUrlsFromText(m.text)) allowedFetchUrls.add(u);
    }
  }
  const fetchUrlTool = createFetchUrlTool({
    allowedUrls: allowedFetchUrls,
    maxChars: computeWebFetchMaxChars(model.contextWindow),
    onStatus: input.callbacks.onStatus,
  });

  const tools: AgentTool<any>[] = [
    emitDraftTool,
    fetchUrlTool,
    createCalculateTool({ onStatus: input.callbacks.onStatus }),
    ...createBlogArchiveTools({
      maxReadChars: Math.min(16_000, computeWebFetchMaxChars(model.contextWindow)),
      onStatus: input.callbacks.onStatus,
    }),
  ];
  if (previousDraft) {
    tools.unshift(
      createPatchDraftTool({
        baseDraft: previousDraft,
        targetVersion,
        effectiveMedia,
        editingSlug: session.editingSlug,
        allSkills,
        ownerName: siteCfg.ownerName,
        buildDraftVersionObject,
        onDraftReady: (draft, skillLabel) => {
          emittedDraft = draft;
          session.drafts[targetVersion] = draft;
          session.latestVersion = targetVersion;
          input.callbacks.onDraftEmitted(draft, skillLabel);
        },
      })
    );
  }

  if (settings.webSearch.enabled && settings.webSearchApiKey) {
    const searchParams = Type.Object({
      query: Type.String({ description: '需要查证的书名、古籍原文、年代或地名检索词' }),
    });
    const webSearchTool: AgentTool<typeof searchParams> = {
      name: 'web_search',
      label: '联网查证典故与书目',
      description: '检索核实随想或文章中提及的书籍出版年份、作者、古籍原句、地名或新概念',
      parameters: searchParams,
      async execute(_toolCallId, params) {
        input.callbacks.onStatus(`正在通过 ${settings.webSearch.provider} 查证「${params.query}」…`);
        searchQueriesUsed.push(params.query);
        try {
          const { hits } = await runWebSearch(
            settings.webSearch.provider,
            settings.webSearchApiKey,
            params.query,
            4
          );
          for (const h of hits) {
            const norm = normalizeUrlForProvenance(h.url);
            if (norm) allowedFetchUrls.add(norm);
          }
          const formatted =
            hits.length > 0
              ? hits.map((h, i) => `[${i + 1}] ${h.title}\n摘录: ${h.snippet}\n来源: ${h.url}`).join('\n\n')
              : '未检索到明确词条，请保持克制白描，勿编造年份细节。';
          return {
            content: [{ type: 'text', text: formatted }],
            details: { query: params.query, count: hits.length },
          };
        } catch (err: unknown) {
          const msg = (err as Error).message;
          return {
            content: [{ type: 'text', text: `联网查证暂时不可用（${msg}），请直接基于现有素材克制润色。` }],
            details: { error: msg },
            isError: true,
          };
        }
      },
    };
    tools.push(webSearchTool);
  }

  const priorHistoryMessages = buildCompactHistoryMessages({ session, model });

  let turnCount = 0;
  let hitTurnLimit = false;
  const agent = new Agent({
    initialState: {
      systemPrompt: composedSystemPrompt,
      model,
      tools,
      thinkingLevel: 'off',
    },
    streamFn: models.streamSimple.bind(models),
    identity: { attribution: null },
    finishTurn(turn) {
      turnCount += 1;
      if (turnCount >= MAX_AGENT_TURNS && turn.toolResults.length > 0) {
        hitTurnLimit = true;
        input.callbacks.onStatus(`已达单轮最大工具调用上限（${MAX_AGENT_TURNS} 轮），自动收束本轮对话。`);
        return { action: 'end' };
      }
      return undefined;
    },
  });

  if (priorHistoryMessages.length > 0) {
    agent.state.messages = [
      ...agent.state.messages,
      ...priorHistoryMessages,
    ];
  }

  let accumulatedReply = '';
  let suppressTextDeltas = false;

  agent.subscribe((event) => {
    if (event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta') {
      if (suppressTextDeltas) return;
      const delta = event.assistantMessageEvent.delta;
      accumulatedReply += delta;
      input.callbacks.onDelta(delta);
    } else if (event.type === 'tool_execution_start') {
      if (event.toolName === 'emit_draft' || event.toolName === 'patch_draft') {
        input.callbacks.onStatus(event.toolName === 'patch_draft' ? '正在精准局部修订草稿…' : '正在整理内容与 Markdown 预览草稿…');
      }
    }
  });

  if (input.signal) {
    input.signal.addEventListener('abort', () => agent.abort(), { once: true });
  }

  const [{ images, mediaNotes }, relatedCandidatesBlock] = await Promise.all([
    prepareMultimodalImages(effectiveMedia, settings.multimodal, computeAttachmentSummaryChars(model.contextWindow)),
    buildCandidateRelatedContextBlock({
      queryText: `${resolvedUserText} ${previousDraft?.title || ''} ${previousDraft?.markdown || ''}`,
      tags: previousDraft?.tags || [],
      excludeSlug: session.editingSlug,
    }),
  ]);
  const mediaContextBlock =
    mediaNotes.length > 0
      ? `\n\n[当前随附媒体素材清单（共 ${effectiveMedia.length} 项）：\n${mediaNotes.join('\n')}\n]`
      : '';

  const promptText = `${effectiveUserText}${mediaContextBlock}${relatedCandidatesBlock}`;
  await agent.prompt(promptText, images.length > 0 ? images : undefined);
  await agent.waitForIdle();

  // Auto-correct once if the model verbally claimed a draft or ignored explicit draft intent without calling emit_draft
  const retryCheck = shouldRetryMissingDraft({
    emittedDraft: Boolean(emittedDraft),
    replyText: accumulatedReply,
    userText: resolvedUserText,
    aborted: Boolean(input.signal?.aborted),
    hasError: Boolean(agent.state.errorMessage),
  });
  if (retryCheck.retry && retryCheck.reason) {
    console.warn(
      `[studio-agent] Missing emit_draft (${retryCheck.reason}), auto-retrying once for session=${input.sessionId}`
    );
    input.callbacks.onStatus('正在补齐右侧草稿预览卡片…');
    suppressTextDeltas = retryCheck.reason === 'ghost_claim' && Boolean(accumulatedReply.trim());
    await agent.prompt(buildDraftRetryInstruction(retryCheck.reason, targetVersion));
    await agent.waitForIdle();
    suppressTextDeltas = false;
  }

  if (agent.state.errorMessage && !accumulatedReply && !emittedDraft) {
    throw new Error(agent.state.errorMessage);
  }

  const finalReply =
    accumulatedReply.trim() ||
    (emittedDraft
      ? `已调用 ${emittedDraft.skill}.md 为您生成草稿 ${emittedDraft.version}，请点击下方卡片在右侧预览。`
      : hitTurnLimit
        ? `已达到单次对话最大工具调用轮数上限（${MAX_AGENT_TURNS} 轮），请补充说明需求后继续。`
        : '已完成梳理。');

  const assistantMsg = {
    id: `msg_${Date.now()}_a`,
    role: 'assistant' as const,
    text: finalReply,
    ...(emittedDraft ? { draftVersion: emittedDraft.version, skillUsed: emittedDraft.skill } : {}),
    ...(searchQueriesUsed.length > 0 ? { searchQueries: searchQueriesUsed } : {}),
    createdAt: new Date().toISOString(),
  };
  const saved = await commitAgentTurnToDraftSession(input.sessionId, {
    editingSlug: session.editingSlug,
    userMessage: userMsg,
    assistantMessage: assistantMsg,
    emittedDraft,
  });
  return { session: saved, replyText: finalReply, emittedDraft };
}
