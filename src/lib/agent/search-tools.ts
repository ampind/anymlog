import type { WebSearchProvider } from '../storage/types';

export interface WebSearchHit {
  title: string;
  url: string;
  snippet: string;
}

export async function runWebSearch(
  provider: WebSearchProvider,
  apiKey: string,
  query: string,
  maxResults = 4
): Promise<{ hits: WebSearchHit[]; latencyMs: number }> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error(`尚未配置 ${provider} 的 API Key`);
  }

  const start = performance.now();
  const q = query.trim();

  if (provider === 'Tavily') {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: key,
        query: q,
        max_results: maxResults,
        search_depth: 'basic',
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Tavily 请求失败 (${res.status}): ${errText.slice(0, 120)}`);
    }
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    return {
      latencyMs: Math.round(performance.now() - start),
      hits: (data.results || []).slice(0, maxResults).map((r) => ({
        title: r.title || '',
        url: r.url || '',
        snippet: r.content || '',
      })),
    };
  }

  if (provider === '博查 Bocha') {
    const res = await fetch('https://api.bochaai.com/v1/web-search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        query: q,
        summary: true,
        count: maxResults,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`博查 Bocha 请求失败 (${res.status}): ${errText.slice(0, 120)}`);
    }
    const data = (await res.json()) as {
      data?: { webPages?: { value?: Array<{ name?: string; url?: string; snippet?: string; summary?: string }> } };
    };
    const items = data.data?.webPages?.value || [];
    return {
      latencyMs: Math.round(performance.now() - start),
      hits: items.slice(0, maxResults).map((r) => ({
        title: r.name || '',
        url: r.url || '',
        snippet: r.summary || r.snippet || '',
      })),
    };
  }

  if (provider === 'Exa') {
    const res = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
      },
      body: JSON.stringify({
        query: q,
        numResults: maxResults,
        contents: { text: { maxCharacters: 400 } },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Exa 请求失败 (${res.status}): ${errText.slice(0, 120)}`);
    }
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; text?: string }>;
    };
    return {
      latencyMs: Math.round(performance.now() - start),
      hits: (data.results || []).slice(0, maxResults).map((r) => ({
        title: r.title || '',
        url: r.url || '',
        snippet: r.text || '',
      })),
    };
  }

  if (provider === 'Serper') {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': key,
      },
      body: JSON.stringify({ q, num: maxResults }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Serper 请求失败 (${res.status}): ${errText.slice(0, 120)}`);
    }
    const data = (await res.json()) as {
      organic?: Array<{ title?: string; link?: string; snippet?: string }>;
    };
    return {
      latencyMs: Math.round(performance.now() - start),
      hits: (data.organic || []).slice(0, maxResults).map((r) => ({
        title: r.title || '',
        url: r.link || '',
        snippet: r.snippet || '',
      })),
    };
  }

  // Brave Search
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${maxResults}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': key,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Brave Search 请求失败 (${res.status}): ${errText.slice(0, 120)}`);
  }
  const data = (await res.json()) as {
    web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
  };
  return {
    latencyMs: Math.round(performance.now() - start),
    hits: (data.web?.results || []).slice(0, maxResults).map((r) => ({
      title: r.title || '',
      url: r.url || '',
      snippet: r.description || '',
    })),
  };
}
