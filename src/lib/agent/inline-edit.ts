import { getLLMSettingsDecrypted, getSystemPrompt } from '../storage/config-repo';
import { getSiteConfig } from '../storage/site-config-repo';
import { buildPiModelsAndTarget } from './runtime';
import { computeTaskMaxTokens } from './token-budget';
import { getStyleMemory } from './style-memory';

export const INLINE_CONTEXT_WINDOW_CHARS = 500;

export const INLINE_EDIT_PRESETS: Record<string, string> = {
  polish: '润色文字，去除 AI 套话与生硬书面腔，保留作者原意与口吻，让句子更自然克制。',
  formal: '将口语化表述整理为清晰流畅的博客书面语，保留全部事实细节与真实情绪，不凭空捏造。',
  concise: '精简冗余字句与重复修饰，保留核心信息与节奏感，让表达更利落。',
  expand: '顺着上下文语境适度展开细节或补充承接，保持自然克制，不编造原文未提及的经历或数据。',
};

export interface InlineEditPromptInput {
  selectedText: string;
  beforeText?: string;
  afterText?: string;
  instruction?: string;
  preset?: string;
}

export function buildInlineEditMessages(params: InlineEditPromptInput & {
  systemPrompt: string;
  styleMemory?: string;
  siteName: string;
  ownerName: string;
  locale?: 'zh-CN' | 'zh-TW' | 'en';
}): { systemPrompt: string; userPrompt: string } {
  const selected = String(params.selectedText || '').trim();
  const before = String(params.beforeText || '').slice(-INLINE_CONTEXT_WINDOW_CHARS);
  const after = String(params.afterText || '').slice(0, INLINE_CONTEXT_WINDOW_CHARS);
  const presetRule = params.preset ? INLINE_EDIT_PRESETS[params.preset] || '' : '';
  const customInstruction = String(params.instruction || '').trim();
  const finalInstruction = customInstruction || presetRule || INLINE_EDIT_PRESETS.polish;

  const resolvedBase = String(params.systemPrompt || '')
    .replace(/\{siteName\}/g, params.siteName || 'anymlog')
    .replace(/\{ownerName\}/g, params.ownerName || 'anymlog')
    .slice(0, 1200);

  const styleBlock = params.styleMemory?.trim()
    ? `\n\n---\n# 作者长期文风记忆（必须遵循）\n${params.styleMemory.trim().slice(0, 1200)}`
    : '';

  const localeRule =
    params.locale === 'en'
      ? '\n5. **Output Language**: Output the rewritten passage in natural, idiomatic **English** (matching the site language) unless the instruction explicitly asks for another language.'
      : params.locale === 'zh-TW'
        ? '\n5. **輸出語言**：預設使用自然道地的**繁體中文**輸出改寫結果（跟隨站點語言），除非指令明確要求改用其他語言。'
        : '\n5. **输出语言**：默认使用自然克制的**简体中文**输出改写结果（跟随站点语言），除非指令明确要求改用其他语言。';

  const systemPrompt = `${resolvedBase}${styleBlock}

---
# 选区局部改写铁律
1. 你正在协助 ${params.ownerName || '作者'} 对文章中的【选中片段】进行局部改写（参考前后文衔接，但只改写选中片段本身）。
2. **先保真意，再做修辞**：绝不脑补原文未提及的事实、时间、地点或因果关系。
3. **纯净输出**：只输出可直接替换原选区的纯净 Markdown 文本片段；**严禁**附加“好的”“修改如下”等开场白、解释说明、引号包裹或重复前后文。
4. 保留合理的行内 Markdown 强调（如 **加粗**、++下划线++、==高亮==），若非指令要求不要擅自新增多级标题。${localeRule}`;

  const userPrompt = [
    before ? `<before-context>\n${before}\n</before-context>` : '',
    `<selected-text>\n${selected}\n</selected-text>`,
    after ? `<after-context>\n${after}\n</after-context>` : '',
    `<instruction>\n${finalInstruction}\n</instruction>`,
    '请直接输出改写后的选区正文：',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { systemPrompt, userPrompt };
}

export async function streamInlineEdit(
  input: InlineEditPromptInput & {
    signal?: AbortSignal;
    onDelta: (delta: string) => void;
  }
): Promise<{ text: string }> {
  const selected = String(input.selectedText || '').trim();
  if (!selected) {
    throw new Error('请先划选需要改写的文字片段');
  }

  const [settings, baseSystemPrompt, siteCfg, styleMemory] = await Promise.all([
    getLLMSettingsDecrypted(),
    getSystemPrompt(),
    getSiteConfig(),
    getStyleMemory(),
  ]);

  if (!settings.hasApiKey || !settings.apiKey) {
    throw new Error('尚未在「LLM 设置」中配置模型 API Key，无法使用划词 AI 改写');
  }

  const { systemPrompt, userPrompt } = buildInlineEditMessages({
    ...input,
    systemPrompt: baseSystemPrompt,
    styleMemory,
    siteName: siteCfg.siteName,
    ownerName: siteCfg.ownerName,
    locale: siteCfg.locale,
  });

  const { models, model } = buildPiModelsAndTarget(settings);
  const stream = models.streamSimple(
    model,
    {
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt, timestamp: Date.now() }],
    },
    {
      maxTokens: computeTaskMaxTokens(model.contextWindow, 'inline-edit', selected.length),
      signal: input.signal,
      timeoutMs: 45000,
    }
  );

  let fullText = '';
  let thinkingChars = 0;
  let stopReason = '';
  for await (const event of stream) {
    if (input.signal?.aborted) break;
    if (event.type === 'text_delta' && event.delta) {
      fullText += event.delta;
      input.onDelta(event.delta);
    } else if (event.type === 'thinking_delta' && event.delta) {
      thinkingChars += event.delta.length;
    } else if (event.type === 'done') {
      stopReason = event.message?.stopReason || '';
      if (!fullText.trim() && Array.isArray(event.message?.content)) {
        const fallback = event.message.content
          .filter((c: any) => c?.type === 'text' && typeof c.text === 'string')
          .map((c: any) => c.text)
          .join('');
        if (fallback.trim()) {
          fullText = fallback;
          input.onDelta(fallback);
        }
      }
      if (stopReason === 'error') {
        throw new Error(event.message?.errorMessage || '划词 AI 改写请求失败');
      }
    } else if (event.type === 'error') {
      throw new Error(event.error?.errorMessage || '划词 AI 改写请求失败');
    }
  }

  const finalText = fullText.trim();
  if (!finalText && !input.signal?.aborted) {
    console.warn('[inline-edit] empty model output', {
      model: model.id,
      stopReason,
      thinkingChars,
      selectedLen: selected.length,
    });
    throw new Error(
      stopReason === 'length'
        ? '模型思考内容过长导致输出截断，请缩短选区或重试'
        : '模型未返回有效改写内容，请重试'
    );
  }
  return { text: finalText };
}
