export type VideoEmbedProvider = 'youtube' | 'bilibili' | 'vimeo';

export interface VideoEmbedInfo {
  provider: VideoEmbedProvider;
  label: string;
  videoId: string;
  embedUrl: string;
  fallbackPosterUrl?: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const BILIBILI_BVID_RE = /^BV[a-zA-Z0-9]{10}$/;
const VIMEO_ID_RE = /^\d{5,14}$/;

/**
 * Parses supported video platform URLs (YouTube, Bilibili, Vimeo) into safe, official embed URLs.
 * Returns null for non-video URLs so regular web pages keep rendering as standard OG bookmark cards.
 */
export function parseVideoEmbed(rawUrl: string | undefined | null): VideoEmbedInfo | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  // 1. YouTube (youtube.com/watch?v=, youtu.be/, youtube.com/shorts/, youtube.com/embed/)
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    let id = '';
    if (segments[0] === 'watch') {
      id = parsed.searchParams.get('v') || '';
    } else if ((segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') && segments[1]) {
      id = segments[1];
    }
    if (YOUTUBE_ID_RE.test(id)) {
      return {
        provider: 'youtube',
        label: 'YouTube',
        videoId: id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`,
        fallbackPosterUrl: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`,
      };
    }
  }
  if (host === 'youtu.be' && segments[0] && YOUTUBE_ID_RE.test(segments[0])) {
    const id = segments[0];
    return {
      provider: 'youtube',
      label: 'YouTube',
      videoId: id,
      embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`,
      fallbackPosterUrl: `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`,
    };
  }

  // 2. Bilibili (bilibili.com/video/BV...)
  if (host === 'bilibili.com' && segments[0] === 'video' && segments[1]) {
    const bvid = segments[1];
    if (BILIBILI_BVID_RE.test(bvid)) {
      return {
        provider: 'bilibili',
        label: 'Bilibili',
        videoId: bvid,
        embedUrl: `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&high_quality=1&autoplay=1`,
      };
    }
  }

  // 3. Vimeo (vimeo.com/<id>)
  if (host === 'vimeo.com') {
    const candidate = segments[0] === 'video' ? segments[1] : segments[0];
    if (candidate && VIMEO_ID_RE.test(candidate)) {
      return {
        provider: 'vimeo',
        label: 'Vimeo',
        videoId: candidate,
        embedUrl: `https://player.vimeo.com/video/${encodeURIComponent(candidate)}?autoplay=1`,
      };
    }
  }

  return null;
}
