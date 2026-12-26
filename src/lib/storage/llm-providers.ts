import type { ContextLengthTier, LLMProviderPreset } from './types';

export interface ProviderDefaultSpec {
  baseUrl: string;
  defaultModel: string;
  defaultContextLength: ContextLengthTier;
  wireApi: 'openai-completions' | 'anthropic-messages' | 'google-generative-ai';
}

export const LLM_PROVIDER_LIST: readonly LLMProviderPreset[] = [
  'google gemini',
  'openrouter',
  'openai',
  'deepseek',
  'minimax_cn',
  'minimax',
  'qwen',
  'qwen_cn',
  'kimi',
  'kimi_cn',
  'glm',
  'glm_cn',
  'custom_openai',
  'custom_anthropic',
] as const;

export const PROVIDER_LABELS: Record<LLMProviderPreset, string> = {
  'google gemini': 'Google Gemini',
  openrouter: 'OpenRouter',
  openai: 'OpenAI',
  deepseek: 'DeepSeek',
  minimax_cn: 'MiniMax (CN)',
  minimax: 'MiniMax (Global)',
  qwen: 'Qwen (Global)',
  qwen_cn: 'Qwen (CN)',
  kimi: 'Kimi (Global)',
  kimi_cn: 'Kimi (CN)',
  glm: 'GLM (Global)',
  glm_cn: 'GLM (CN)',
  custom_openai: 'OpenAI Compatible',
  custom_anthropic: 'Anthropic Compatible',
};

export const CONTEXT_LENGTH_TIERS: readonly ContextLengthTier[] = [
  '32K',
  '64K',
  '128K',
  '256K',
  '1024K',
] as const;

export const PROVIDER_DEFAULTS: Record<LLMProviderPreset, ProviderDefaultSpec> = {
  'google gemini': {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-3.8-flash',
    defaultContextLength: '1024K',
    wireApi: 'google-generative-ai',
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-3.8-flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6-luna',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  minimax_cn: {
    baseUrl: 'https://api.minimaxi.com/v1',
    defaultModel: 'MiniMax-M3.1-Flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  minimax: {
    baseUrl: 'https://api.minimax.io/v1',
    defaultModel: 'MiniMax-M3.1-Flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  qwen: {
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  qwen_cn: {
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  kimi: {
    baseUrl: 'https://api.moonshot.ai/v1',
    defaultModel: 'kimi-k3.1-pro-highspeed',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  kimi_cn: {
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k3.1-pro-highspeed',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  glm: {
    baseUrl: 'https://api.z.ai/api/paas/v4',
    defaultModel: 'glm-5.3-flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  glm_cn: {
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-5.3-flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  custom_openai: {
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6-luna',
    defaultContextLength: '128K',
    wireApi: 'openai-completions',
  },
  custom_anthropic: {
    baseUrl: 'https://api.minimaxi.com/anthropic',
    defaultModel: 'MiniMax-M3.1-Flash',
    defaultContextLength: '256K',
    wireApi: 'anthropic-messages',
  },
};

const LEGACY_PROVIDER_MAP: Record<string, LLMProviderPreset> = {
  'google gemini': 'google gemini',
  google_gemini: 'google gemini',
  gemini: 'google gemini',
  openrouter: 'openrouter',
  deepseek: 'deepseek',
  openai: 'openai',
  minimax_cn: 'minimax_cn',
  minimax: 'minimax',
  qwen: 'qwen',
  qwen_cn: 'qwen_cn',
  通义千问: 'qwen_cn',
  kimi: 'kimi',
  kimi_cn: 'kimi_cn',
  glm: 'glm',
  glm_cn: 'glm_cn',
  custom_openai: 'custom_openai',
  openai_compatible: 'custom_openai',
  '自定义 openai 兼容': 'custom_openai',
  custom_anthropic: 'custom_anthropic',
  anthropic: 'custom_anthropic',
  'anthropic claude': 'custom_anthropic',
};

export function normalizeProviderPreset(raw?: string | null): LLMProviderPreset {
  if (!raw) return 'google gemini';
  const trimmed = raw.trim();
  if (trimmed in PROVIDER_DEFAULTS) {
    return trimmed as LLMProviderPreset;
  }
  const mapped = LEGACY_PROVIDER_MAP[trimmed.toLowerCase()];
  return mapped || 'google gemini';
}

export function normalizeContextLength(
  raw: string | undefined | null,
  fallback: ContextLengthTier
): ContextLengthTier {
  if (raw && (CONTEXT_LENGTH_TIERS as readonly string[]).includes(raw)) {
    return raw as ContextLengthTier;
  }
  return fallback;
}
