import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { TextContent } from '@earendil-works/pi-ai';
import { DATA_PATHS } from '../env';
import { atomicWriteFile, fileMutex } from '../storage/atomic';
import { getLLMSettingsDecrypted } from '../storage/config-repo';
import { buildPiModelsAndTarget } from './runtime';
import { computeStyleReflectionInputChars, computeTaskMaxTokens } from './token-budget';

export interface StyleSuggestionItem {
  id: string;
  rule: string;
  evidence: string;
  postSlug: string;
  createdAt: string;
}

const MAX_SUGGESTIONS = 15;
const MAX_STYLE_MEMORY_CHARS = 6000;

function getStyleMemoryPath(): string {
  return path.join(DATA_PATHS.configDir, 'STYLE_MEMORY.md');
}

function getStyleSuggestionsPath(): string {
  return path.join(DATA_PATHS.configDir, 'style-suggestions.json');
}

export async function getStyleMemory(): Promise<string> {
  try {
    const raw = await fs.readFile(getStyleMemoryPath(), 'utf-8');
    return raw.trim();
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return '';
    throw err;
  }
}

export async function saveStyleMemory(content: string): Promise<string> {
  const cleaned = String(content || '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_STYLE_MEMORY_CHARS);
  const filePath = getStyleMemoryPath();
  await fileMutex.runExclusive(filePath, async () => {
    await atomicWriteFile(filePath, cleaned ? `${cleaned}\n` : '');
  });
  return cleaned;
}

export async function listStyleSuggestions(): Promise<StyleSuggestionItem[]> {
  try {
    const raw = await fs.readFile(getStyleSuggestionsPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is StyleSuggestionItem =>
        Boolean(x && typeof x.id === 'string' && typeof x.rule === 'string' && x.rule.trim())
    );
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
    return [];
  }
}

async function writeStyleSuggestions(items: StyleSuggestionItem[]): Promise<void> {
  const filePath = getStyleSuggestionsPath();
  await fileMutex.runExclusive(filePath, async () => {
    await atomicWriteFile(filePath, JSON.stringify(items.slice(0, MAX_SUGGESTIONS), null, 2) + '\n');
  });
}

export async function enqueueStyleSuggestions(
  incoming: Array<{ rule: string; evidence?: string }>,
  postSlug: string
): Promise<StyleSuggestionItem[]> {
  const [existingMemory, existingSuggestions] = await Promise.all([
    getStyleMemory(),
    listStyleSuggestions(),
  ]);

  const seenRules = new Set<string>([
    ...existingMemory
      .split('\n')
      .map((l) => l.replace(/^[-*•\s]+/, '').trim())
      .filter(Boolean),
    ...existingSuggestions.map((s) => s.rule.trim()),
  ]);

  const added: StyleSuggestionItem[] = [];
  const now = new Date().toISOString();
  for (const item of incoming) {
    const rule = String(item.rule || '').replace(/^[-*•\s]+/, '').trim();
    if (!rule || rule.length < 4 || rule.length > 120 || seenRules.has(rule)) continue;
    seenRules.add(rule);
    added.push({
      id: `sty_${crypto.randomBytes(4).toString('hex')}`,
      rule,
      evidence: String(item.evidence || '').trim().slice(0, 140),
      postSlug,
      createdAt: now,
    });
  }

  if (added.length === 0) return existingSuggestions;
  const merged = [...added, ...existingSuggestions].slice(0, MAX_SUGGESTIONS);
  await writeStyleSuggestions(merged);
  return merged;
}

export async function approveStyleSuggestion(id: string): Promise<{
  memory: string;
  suggestions: StyleSuggestionItem[];
  approved?: StyleSuggestionItem;
}> {
  const suggestions = await listStyleSuggestions();
  const target = suggestions.find((s) => s.id === id);
  const remaining = suggestions.filter((s) => s.id !== id);
  if (!target) {
    return { memory: await getStyleMemory(), suggestions };
  }

  const currentMemory = await getStyleMemory();
  const line = `- ${target.rule}`;
  const nextMemory = currentMemory ? `${currentMemory}\n${line}` : line;
  const savedMemory = await saveStyleMemory(nextMemory);
  await writeStyleSuggestions(remaining);
  return { memory: savedMemory, suggestions: remaining, approved: target };
}

export async function dismissStyleSuggestion(id: string): Promise<StyleSuggestionItem[]> {
  const suggestions = await listStyleSuggestions();
  const remaining = suggestions.filter((s) => s.id !== id);
  if (remaining.length !== suggestions.length) {
    await writeStyleSuggestions(remaining);
  }
  return remaining;
}

/**
 * Pure check: only trigger reflection when the author meaningfully edited the AI draft.
 */
export function hasMeaningfulDraftEdits(v1Markdown: string, finalMarkdown: string): boolean {
  const a = String(v1Markdown || '').trim();
  const b = String(finalMarkdown || '').trim();
  if (!a || !b || a === b) return false;
  if (Math.abs(a.length - b.length) >= 25) return true;
  let diffs = 0;
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (a[i] !== b[i]) diffs += 1;
    if (diffs >= 25) return true;
  }
  return false;
}

export function parseStyleSuggestionJson(rawText: string): Array<{ rule: string; evidence: string }> {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const match = cleaned.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const arr = JSON.parse(match[0]);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((item) => ({
        rule: typeof item?.rule === 'string' ? item.rule.trim() : '',
        evidence: typeof item?.evidence === 'string' ? item.evidence.trim() : '',
      }))
      .filter((x) => x.rule.length >= 4)
      .slice(0, 3);
  } catch (err) {
    void err;
    return [];
  }
}

/**
 * Background fire-and-forget style reflection using the configured primary LLM.
 * Never throws or blocks publishing.
 */
export async function maybeExtractStyleSuggestions(params: {
  v1Markdown: string;
  finalMarkdown: string;
  postSlug: string;
}): Promise<StyleSuggestionItem[]> {
  if (!hasMeaningfulDraftEdits(params.v1Markdown, params.finalMarkdown)) {
    return [];
  }
  const settings = await getLLMSettingsDecrypted();
  if (!settings.hasApiKey || !settings.apiKey) {
    return [];
  }

  try {
    const existingMemory = await getStyleMemory();
    const { models, model } = buildPiModelsAndTarget(settings);
    const draftSliceChars = computeStyleReflectionInputChars(model.contextWindow);
    const prompt = [
      '请对比下面同一篇博客的【AI 初稿】与【作者人工精修后的发布终稿】，仅在存在**非常明确、高度可复用的长期写作风格偏好**时，提炼 0~2 条建议（宁缺毋滥）。',
      '严格筛选标准：',
      '1. 默认保守——如果只是针对本篇文章具体事实、时间、地名、个别措辞或偶发段落结构的改动，请直接返回 []，不要硬凑结论。',
      '2. 仅当作者明显体现出跨文章成立的长期习惯（如禁用感叹号/套话、固定标点或句式节奏、鲜明的人称/语气克制度）时才输出。',
      '3. 每条 rule 控制在 10~36 字，简洁可执行；evidence 用一句简短的话说明依据。',
      '4. 不要重复【已有文风记忆】中已存在的规则。',
      '5. 只输出严格 JSON 数组：[{"rule":"...","evidence":"..."}] 或 []，不要输出任何其他文字。',
      existingMemory ? `\n【已有文风记忆】\n${existingMemory.slice(0, 1500)}` : '',
      `\n【AI 初稿】\n${params.v1Markdown.slice(0, draftSliceChars)}`,
      `\n【作者发布终稿】\n${params.finalMarkdown.slice(0, draftSliceChars)}`,
    ]
      .filter(Boolean)
      .join('\n');

    const msg = await models.completeSimple(
      model,
      {
        systemPrompt: '你是一位克制精准的文字编辑，擅长从作者的改稿痕迹中提炼简明长期文风规则。只输出 JSON 数组。',
        messages: [{ role: 'user', content: prompt, timestamp: Date.now() }],
      },
      { maxTokens: computeTaskMaxTokens(model.contextWindow, 'style-reflection'), timeoutMs: 45000 }
    );

    if (msg.stopReason === 'error') {
      console.warn('[style-memory] reflection model returned error:', msg.errorMessage || 'unknown');
      return [];
    }
    const text = msg.content
      .filter((c): c is TextContent => c.type === 'text')
      .map((c) => c.text)
      .join('');
    if (!text.trim()) {
      console.warn('[style-memory] reflection returned empty text (stopReason=%s)', msg.stopReason);
      return [];
    }
    const parsed = parseStyleSuggestionJson(text);
    if (parsed.length === 0) return [];
    return await enqueueStyleSuggestions(parsed, params.postSlug);
  } catch (err) {
    console.warn('[style-memory] background reflection skipped:', (err as Error)?.message || err);
    return [];
  }
}
