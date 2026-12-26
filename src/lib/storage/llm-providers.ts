import type { ContextLengthTier, LLMProviderPreset } from './types';

export interface ProviderDefaultSpec {
  baseUrl: string;
  defaultModel: string;
  defaultContextLength: ContextLengthTier;
  wireApi: 'openai-completions' | 'anthropic-messages' | 'google-generative-ai';
}

export const LLM_PROVIDER_LIST: readonly LLMProviderPreset[] = [
  'deepseek',
  'openai',
  'google gemini',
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

export const CONTEXT_LENGTH_TIERS: readonly ContextLengthTier[] = [
  '32K',
  '64K',
  '128K',
  '256K',
  '1024K',
] as const;

export const PROVIDER_DEFAULTS: Record<LLMProviderPreset, ProviderDefaultSpec> = {
  deepseek: {
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-flash',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6.1-terra',
    defaultContextLength: '1024K',
    wireApi: 'openai-completions',
  },
  'google gemini': {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-3.8-flash',
    defaultContextLength: '1024K',
    wireApi: 'google-generative-ai',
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
    defaultModel: 'gpt-6.1-terra',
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
  deepseek: 'deepseek',
  openai: 'openai',
  'google gemini': 'google gemini',
  google_gemini: 'google gemini',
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
  '自定义 openai 兼容': 'custom_openai',
  custom_anthropic: 'custom_anthropic',
  'anthropic claude': 'custom_anthropic',
};

export function normalizeProviderPreset(raw?: string | null): LLMProviderPreset {
  if (!raw) return 'deepseek';
  const trimmed = raw.trim();
  if (trimmed in PROVIDER_DEFAULTS) {
    return trimmed as LLMProviderPreset;
  }
  const mapped = LEGACY_PROVIDER_MAP[trimmed.toLowerCase()];
  return mapped || 'deepseek';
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
