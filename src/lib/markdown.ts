import { renderProseMarkdown } from './markdown-prose';
import { toShanghaiDateParts } from './storage/posts-repo';

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Serializes data into JSON safe for embedding directly inside HTML `<script>` blocks.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so `</script>` or `<!--` in user comments can never break out.
 */
export function serializeSafeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Highlights search terms in HTML safely (only inside text nodes, never inside HTML tag attributes).
 */
export function highlightHtmlSafe(html: string, query?: string): string {
  if (!query || !query.trim()) return html;
  const terms = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map(escapeRegex);
  if (terms.length === 0) return html;

  const pattern = new RegExp(`(${terms.join('|')})`, 'gi');
  return html
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (part.startsWith('<') && part.endsWith('>')) return part;
      return part.replace(
        pattern,
        '<mark class="bg-secondary-container text-primary px-1 rounded-sm">$1</mark>'
      );
    })
    .join('');
}

export function highlightPlainText(text: string, query?: string): string {
  return highlightHtmlSafe(escapeHtml(text), query);
}

export function renderMarkdownSafe(md: string, highlightQuery?: string): string {
  const clean = renderProseMarkdown(md || '');
  return highlightQuery ? highlightHtmlSafe(clean, highlightQuery) : clean;
}

/**
 * Returns true when Markdown body already embeds an inline image (either referencing post media or via `![](...)` / `<img>`),
 * used to avoid duplicating the top `cover-top` banner image in article list/detail views.
 */
export function hasInlineImageInMarkdown(
  markdown: string,
  mediaImages: Array<{ src?: string }> = []
): boolean {
  if (!markdown) return false;
  if (mediaImages.some((img) => Boolean(img?.src) && markdown.includes(img.src!))) {
    return true;
  }
  return /!\[[^\]]*\]\([^)]+\)|<img\b[^>]*\bsrc=/i.test(markdown);
}

export function formatTimelineTimestamp(iso: string, includeYear = false): string {
  const { year, month, day, hour, minute } = toShanghaiDateParts(iso);
  const nowParts = toShanghaiDateParts(new Date().toISOString());
  if (includeYear || year !== nowParts.year) {
    return `${year}年${month}月${day}日 ${hour}:${minute}`;
  }
  return `${month}月${day}日 ${hour}:${minute}`;
}

export function formatCommentTime(iso: string): string {
  const date = new Date(iso);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 90) return '刚刚';
  const { year, month, day, hour, minute } = toShanghaiDateParts(iso);
  const nowParts = toShanghaiDateParts(new Date().toISOString());
  if (year === nowParts.year && month === nowParts.month && day === nowParts.day) {
    return `${hour}:${minute}`;
  }
  return `${month}月${day}日`;
}

export function formatDurationClock(seconds?: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}
