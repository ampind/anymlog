import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_PATHS } from './env';
import { extractUrlsFromText, fetchSafeRemoteResponse } from './agent/fetch-tools';
import type { LinkPreviewCard } from './storage/types';

const FETCH_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 1536 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

const IMAGE_EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

async function safeFetchBuffer(rawUrl: string, maxBytes: number): Promise<{
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
}> {
  const res = await fetchSafeRemoteResponse(rawUrl, {
    maxBytes,
    maxRedirects: MAX_REDIRECTS,
    timeoutMs: FETCH_TIMEOUT_MS,
    headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  return {
    finalUrl: res.finalUrl,
    contentType: res.contentType,
    buffer: res.buffer,
  };
}

function decodeHtmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const re1 = new RegExp(
    `<meta[^>]*\\b${attrName}=["']${attrValue}["'][^>]*\\bcontent=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b${attrName}=["']${attrValue}["'][^>]*>`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m ? decodeHtmlEntities(m[1]) : '';
}

export function parseOgMetadataFromHtml(
  html: string,
  pageUrl: string
): { title: string; description?: string; siteName?: string; imageUrl?: string } {
  const ogTitle = extractMetaContent(html, 'property', 'og:title') || extractMetaContent(html, 'name', 'twitter:title');
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  const fallbackHost = (() => {
    try {
      return new URL(pageUrl).hostname;
    } catch (err) {
      void err;
      return pageUrl;
    }
  })();

  const title = (ogTitle || decodeHtmlEntities(titleTag) || fallbackHost).slice(0, 120);
  const description = (
    extractMetaContent(html, 'property', 'og:description') ||
    extractMetaContent(html, 'name', 'description') ||
    extractMetaContent(html, 'name', 'twitter:description')
  ).slice(0, 200);
  const siteName = (extractMetaContent(html, 'property', 'og:site_name') || fallbackHost).slice(0, 60);
  const rawImage =
    extractMetaContent(html, 'property', 'og:image') ||
    extractMetaContent(html, 'name', 'twitter:image');

  let imageUrl: string | undefined;
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, pageUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        imageUrl = resolved.toString();
      }
    } catch (err) {
      void err;
    }
  }

  return {
    title,
    ...(description ? { description } : {}),
    ...(siteName ? { siteName } : {}),
    ...(imageUrl ? { imageUrl } : {}),
  };
}

export function extractLinkCardCandidatesFromMarkdown(markdown: string, maxCount = 2): string[] {
  const withoutCode = String(markdown || '').replace(/```[\s\S]*?```/g, '');
  const urls = extractUrlsFromText(withoutCode);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const u of urls) {
    if (seen.has(u)) continue;
    if (/\.(?:png|jpe?g|webp|gif|svg|mp4|webm|mp3|wav|flac|pdf|zip)(?:\?|$)/i.test(u)) continue;
    seen.add(u);
    out.push(u);
    if (out.length >= maxCount) break;
  }
  return out;
}

async function localizeOgImage(imageUrl: string): Promise<string | undefined> {
  try {
    const res = await safeFetchBuffer(imageUrl, MAX_IMAGE_BYTES);
    const mime = res.contentType.split(';')[0].trim();
    const ext = IMAGE_EXT_BY_MIME[mime];
    if (!ext || res.buffer.length < 128) return undefined;

    const hash = crypto.createHash('sha256').update(res.buffer).digest('hex').slice(0, 14);
    const relDir = 'link-covers';
    const fileName = `${hash}.${ext}`;
    const fullDir = path.join(DATA_PATHS.mediaDir, relDir);
    await fs.mkdir(fullDir, { recursive: true });
    await fs.writeFile(path.join(fullDir, fileName), res.buffer);
    return `/media/${relDir}/${fileName}`;
  } catch (err) {
    void err;
    return undefined;
  }
}

export async function fetchAndLocalizeLinkPreview(rawUrl: string): Promise<LinkPreviewCard | null> {
  try {
    const res = await safeFetchBuffer(rawUrl, MAX_HTML_BYTES);
    if (!res.contentType.includes('text/html') && !res.contentType.includes('application/xhtml')) {
      return null;
    }
    const html = res.buffer.toString('utf-8');
    const meta = parseOgMetadataFromHtml(html, res.finalUrl);
    const localImage = meta.imageUrl ? await localizeOgImage(meta.imageUrl) : undefined;
    return {
      url: res.finalUrl,
      title: meta.title,
      ...(meta.description ? { description: meta.description } : {}),
      ...(meta.siteName ? { siteName: meta.siteName } : {}),
      ...(localImage ? { image: localImage } : {}),
    };
  } catch (err) {
    console.warn('[link-preview] skipped:', rawUrl, (err as Error)?.message || err);
    return null;
  }
}

export async function enrichLinkCardsForMarkdown(
  markdown: string,
  existingCards: LinkPreviewCard[] = []
): Promise<LinkPreviewCard[]> {
  const candidates = extractLinkCardCandidatesFromMarkdown(markdown, 2);
  if (candidates.length === 0) return existingCards;

  const byUrl = new Map<string, LinkPreviewCard>();
  for (const c of existingCards) {
    if (c?.url) byUrl.set(c.url, c);
  }

  const results: LinkPreviewCard[] = [...existingCards];
  for (const url of candidates) {
    if (byUrl.has(url)) continue;
    const card = await fetchAndLocalizeLinkPreview(url);
    if (card && !byUrl.has(card.url)) {
      byUrl.set(card.url, card);
      results.push(card);
    }
  }
  return results.slice(0, 3);
}
