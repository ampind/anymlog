import { DATA_PATHS } from '../env';
import { readJsonIfExists, updateJsonLocked } from './atomic';
import { decryptSecret, encryptSecret, type EncryptedPayload } from './crypto';
import {
  LLM_PROVIDER_LIST,
  normalizeContextLength,
  normalizeProviderPreset,
  PROVIDER_DEFAULTS,
} from './llm-providers';
import type {
  ContextLengthTier,
  LLMProviderPreset,
  LLMProviderProfilePublic,
  LLMSettingsDecrypted,
  LLMSettingsPublic,
  WebSearchProvider,
} from './types';

interface StoredProviderProfile {
  baseUrl?: string;
  encryptedApiKey?: EncryptedPayload | null;
  modelName?: string;
  contextLength?: ContextLengthTier;
}

interface StoredLLMConfig {
  provider: string;
  baseUrl?: string;
  encryptedApiKey?: EncryptedPayload | null;
  modelName?: string;
  contextLength?: ContextLengthTier;
  profiles?: Partial<Record<LLMProviderPreset, StoredProviderProfile>>;
  multimodal: { image: boolean; video: boolean; audio: boolean };
  webSearch: {
    enabled: boolean;
    provider: WebSearchProvider;
    encryptedApiKey?: EncryptedPayload | null;
  };
}

const DEFAULT_STORED_LLM: StoredLLMConfig = {
  provider: 'google gemini',
  profiles: {},
  multimodal: { image: true, video: true, audio: false },
  webSearch: { enabled: false, provider: 'Tavily', encryptedApiKey: null },
};

function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 5)}••••••${secret.slice(-4)}`;
}

function hydrateStoredConfig(raw: StoredLLMConfig): StoredLLMConfig {
  const active = normalizeProviderPreset(raw.provider);
  const profiles: Partial<Record<LLMProviderPreset, StoredProviderProfile>> = {};
  if (raw.profiles && typeof raw.profiles === 'object') {
    for (const [k, v] of Object.entries(raw.profiles)) {
      if (v) profiles[normalizeProviderPreset(k)] = { ...v };
    }
  }
  // 兼容旧版单字段结构：将顶层配置无缝迁移进对应服务商 profile
  if (
    !profiles[active] &&
    (raw.encryptedApiKey || raw.baseUrl || raw.modelName || raw.contextLength)
  ) {
    profiles[active] = {
      baseUrl: raw.baseUrl,
      encryptedApiKey: raw.encryptedApiKey ?? null,
      modelName: raw.modelName,
      contextLength: raw.contextLength,
    };
  }
  return {
    provider: active,
    profiles,
    multimodal: {
      image: Boolean(raw.multimodal?.image ?? true),
      video: Boolean(raw.multimodal?.video ?? true),
      audio: Boolean(raw.multimodal?.audio ?? false),
    },
    webSearch: {
      enabled: Boolean(raw.webSearch?.enabled ?? false),
      provider: raw.webSearch?.provider || 'Tavily',
      encryptedApiKey: raw.webSearch?.encryptedApiKey ?? null,
    },
  };
}

export async function getLLMSettingsDecrypted(): Promise<LLMSettingsDecrypted> {
  const raw = await readJsonIfExists<StoredLLMConfig>(DATA_PATHS.llmConfigFile, DEFAULT_STORED_LLM);
  const stored = hydrateStoredConfig(raw);
  const activeProvider = normalizeProviderPreset(stored.provider);
  const providerProfiles = {} as Record<LLMProviderPreset, LLMProviderProfilePublic>;
  const providerApiKeys = {} as Record<LLMProviderPreset, string>;

  for (const p of LLM_PROVIDER_LIST) {
    const def = PROVIDER_DEFAULTS[p];
    const saved = stored.profiles?.[p];
    const key = decryptSecret(saved?.encryptedApiKey);
    providerApiKeys[p] = key;
    providerProfiles[p] = {
      baseUrl: saved?.baseUrl?.trim() || def.baseUrl,
      hasApiKey: Boolean(key),
      maskedApiKey: maskSecret(key),
      modelName: saved?.modelName?.trim() || def.defaultModel,
      contextLength: normalizeContextLength(saved?.contextLength, def.defaultContextLength),
    };
  }

  const activeProfile = providerProfiles[activeProvider];
  const webSearchApiKey = decryptSecret(stored.webSearch?.encryptedApiKey);
  return {
    provider: activeProvider,
    baseUrl: activeProfile.baseUrl,
    apiKey: providerApiKeys[activeProvider],
    hasApiKey: activeProfile.hasApiKey,
    maskedApiKey: activeProfile.maskedApiKey,
    modelName: activeProfile.modelName,
    contextLength: activeProfile.contextLength,
    providerProfiles,
    providerApiKeys,
    multimodal: stored.multimodal,
    webSearch: {
      enabled: stored.webSearch.enabled,
      provider: stored.webSearch.provider,
      hasApiKey: Boolean(webSearchApiKey),
      maskedApiKey: maskSecret(webSearchApiKey),
    },
    webSearchApiKey,
  };
}

export async function getLLMSettingsPublic(): Promise<LLMSettingsPublic> {
  const {
    apiKey: _a,
    providerApiKeys: _p,
    webSearchApiKey: _w,
    ...pub
  } = await getLLMSettingsDecrypted();
  return pub;
}

export async function saveLLMSettings(patch: {
  provider?: string;
  baseUrl?: string;
  apiKey?: string;
  modelName?: string;
  contextLength?: ContextLengthTier;
  multimodal?: { image: boolean; video: boolean; audio: boolean };
  webSearch?: { enabled?: boolean; provider?: WebSearchProvider; apiKey?: string };
}): Promise<LLMSettingsPublic> {
  await updateJsonLocked<StoredLLMConfig>(DATA_PATHS.llmConfigFile, DEFAULT_STORED_LLM, (curr) => {
    const next = hydrateStoredConfig(structuredClone(curr));
    const targetProvider = patch.provider
      ? normalizeProviderPreset(patch.provider)
      : normalizeProviderPreset(next.provider);

    if (patch.provider) next.provider = targetProvider;
    const def = PROVIDER_DEFAULTS[targetProvider];
    const prof: StoredProviderProfile = { ...(next.profiles?.[targetProvider] || {}) };

    if (patch.baseUrl !== undefined) prof.baseUrl = patch.baseUrl.trim() || def.baseUrl;
    if (patch.modelName !== undefined) prof.modelName = patch.modelName.trim() || def.defaultModel;
    if (patch.contextLength) {
      prof.contextLength = normalizeContextLength(patch.contextLength, def.defaultContextLength);
    }
    if (patch.apiKey !== undefined) {
      const trimmed = patch.apiKey.trim();
      if (trimmed && !trimmed.includes('••••')) prof.encryptedApiKey = encryptSecret(trimmed);
      else if (trimmed === '') prof.encryptedApiKey = null;
    }
    if (!next.profiles) next.profiles = {};
    next.profiles[targetProvider] = prof;

    if (patch.multimodal) {
      next.multimodal = {
        image: Boolean(patch.multimodal.image),
        video: Boolean(patch.multimodal.video),
        audio: Boolean(patch.multimodal.audio),
      };
    }
    if (patch.webSearch) {
      if (patch.webSearch.enabled !== undefined) {
        next.webSearch.enabled = Boolean(patch.webSearch.enabled);
      }
      if (patch.webSearch.provider) next.webSearch.provider = patch.webSearch.provider;
      if (patch.webSearch.apiKey !== undefined) {
        const trimmed = patch.webSearch.apiKey.trim();
        if (trimmed && !trimmed.includes('••••')) {
          next.webSearch.encryptedApiKey = encryptSecret(trimmed);
        } else if (trimmed === '') {
          next.webSearch.encryptedApiKey = null;
        }
      }
    }
    return next;
  });

  return getLLMSettingsPublic();
}
