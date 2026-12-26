/**
 * Safe, lightweight Markdown-to-HTML renderer for Studio AI Agent chat bubbles.
 * Escapes all raw HTML first so XSS is structurally impossible, and handles
 * CJK-punctuation-adjacent bold/code cleanly (unlike strict CommonMark flanking rules).
 */

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  return /^https?:\/\/[^\s<>]+$/i.test(trimmed);
}

function renderInlineMarkdown(rawLine: string): string {
  // 1. Escape raw HTML first
  let text = escapeHtml(rawLine);

  // 2. Protect inline code spans so emphasis markers inside code stay untouched
  const codeSpans: string[] = [];
  text = text.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // 3. Links: [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, rawUrl) => {
    const decodedUrl = rawUrl.replace(/&amp;/g, '&');
    if (!isSafeUrl(decodedUrl)) return label;
    return `<a href="${escapeHtml(decodedUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // 4. Highlight (==...==), Underline (++...++), Bold (**...** or __...__) — CJK punctuation friendly
  text = text.replace(/==([^\s=](?:[^\n=]*?[^\s=])?)==/g, '<mark class="prose-mark">$1</mark>');
  text = text.replace(/\+\+([^\s+](?:[^\n+]*?[^\s+])?)\+\+/g, '<u class="prose-underline">$1</u>');
  text = text.replace(/\*\*([^\n*](?:[^\n]*?[^\n*])?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^\n_](?:[^\n]*?[^\n_])?)__/g, '<strong>$1</strong>');

  // 5. Strikethrough (~~...~~)
  text = text.replace(/~~([^\n~](?:[^\n]*?[^\n~])?)~~/g, '<del>$1</del>');

  // 6. Italic (*...*) — avoid matching empty or spaces-only
  text = text.replace(/(?<!\*)\*([^\s*](?:[^\n*]*?[^\s*])?)\*(?!\*)/g, '<em>$1</em>');

  // 7. Restore protected inline code spans
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codeSpans[Number(idx)] || '');

  return text;
}

export function renderAgentMarkdownHtml(raw: string): string {
  const normalized = String(raw || '').replace(/\r\n?/g, '\n');
  if (!normalized.trim()) return '';

  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block ```
    if (/^\s*```/.test(line)) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        codeLines.push(escapeHtml(lines[i]));
        i += 1;
      }
      if (i < lines.length) i += 1; // consume closing fence
      blocks.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push('<hr />');
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = line.match(/^\s*(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(4, Math.max(2, headingMatch[1].length + 1));
      blocks.push(`<h${level}>${renderInlineMarkdown(headingMatch[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const inner = quoteLines.map((l) => renderInlineMarkdown(l)).join('<br />');
      blocks.push(`<blockquote><p>${inner}</p></blockquote>`);
      continue;
    }

    // Ordered list (1. item)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*\d+\.\s+/, '');
        items.push(`<li>${renderInlineMarkdown(content)}</li>`);
        i += 1;
      }
      blocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Unordered list (- item / * item)
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*[-*•]\s+/, '');
        items.push(`<li>${renderInlineMarkdown(content)}</li>`);
        i += 1;
      }
      blocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Regular paragraph (merge consecutive plain lines until blank or block starter)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(?:```|#{1,4}\s+|>\s?|\d+\.\s+|[-*•]\s+|(?:---|\*\*\*|___)\s*$)/.test(lines[i])
    ) {
      paraLines.push(renderInlineMarkdown(lines[i]));
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push(`<p>${paraLines.join('<br />')}</p>`);
    }
  }

  return blocks.join('');
}
