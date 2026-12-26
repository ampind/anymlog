import type { APIRoute } from 'astro';
import { testLLMConnection } from '../../../lib/agent/runtime';
import { runWebSearch } from '../../../lib/agent/search-tools';
import {
  getLLMSettingsDecrypted,
  getLLMSettingsPublic,
  PROVIDER_DEFAULTS,
  saveLLMSettings,
} from '../../../lib/storage/config-repo';
import { normalizeProviderPreset } from '../../../lib/storage/llm-providers';
import type { WebSearchProvider } from '../../../lib/storage/types';

export const GET: APIRoute = async ({ url }) => {
  const reveal = url.searchParams.get('reveal') === '1';
  if (reveal) {
    const full = await getLLMSettingsDecrypted();
    const providerParam = url.searchParams.get('provider');
    const selectedProvider = providerParam ? normalizeProviderPreset(providerParam) : full.provider;
    return Response.json({
      ok: true,
      settings: {
        ...full,
        apiKey: full.providerApiKeys[selectedProvider] || '',
      },
      providerDefaults: PROVIDER_DEFAULTS,
    });
  }
  const settings = await getLLMSettingsPublic();
  return Response.json({ ok: true, settings, providerDefaults: PROVIDER_DEFAULTS });
};

export const PUT: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const settings = await saveLLMSettings(body);
    return Response.json({ ok: true, settings });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '保存配置失败' },
      { status: 400 }
    );
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as {
      target?: 'llm' | 'search';
      provider?: any;
      baseUrl?: string;
      apiKey?: string;
      modelName?: string;
      searchProvider?: WebSearchProvider;
      searchApiKey?: string;
    };

    if (body.target === 'search') {
      const saved = await getLLMSettingsDecrypted();
      const provider = body.searchProvider || saved.webSearch.provider;
      const key =
        body.searchApiKey && !body.searchApiKey.includes('••••')
          ? body.searchApiKey
          : saved.webSearchApiKey;
      const { latencyMs, hits } = await runWebSearch(provider, key, '杭州西湖孤山', 1);
      return Response.json({
        ok: true,
        latencyMs,
        message: `${provider} 连通成功 · 延迟 ${latencyMs}ms（返回 ${hits.length} 条结果）`,
      });
    }

    const { latencyMs, replyPreview } = await testLLMConnection({
      provider: body.provider,
      baseUrl: body.baseUrl,
      apiKey: body.apiKey,
      modelName: body.modelName,
    });
    return Response.json({
      ok: true,
      latencyMs,
      message: `连通成功 · 延迟 ${latencyMs}ms（${replyPreview}）`,
    });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '连接测试未通过' },
      { status: 400 }
    );
  }
};
