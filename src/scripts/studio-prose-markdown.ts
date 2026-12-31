/**
 * Client-side 24-tag Markdown prose renderer + lossless DOM-to-Markdown serializer
 * for Studio visual preview & post edit drawers.
 * Keeps 1:1 HTML/CSS parity with `src/lib/markdown-prose.ts` + `src/styles/prose.css`.
 */
import { Marked } from 'marked';

const clientProseMarked = new Marked({
  gfm: true,
  breaks: true,
});

clientProseMarked.use({
  extensions: [
    {
      name: 'proseHighlight',
      level: 'inline',
      start(src: string) {
        return src.indexOf('==');
      },
      tokenizer(src: string) {
        const match = /^==([^\s=](?:[^=]*?[^\s=])?)==/.exec(src);
        if (!match) return undefined;
        return {
          type: 'proseHighlight',
          raw: match[0],
          text: match[1],
          tokens: this.lexer.inlineTokens(match[1]),
        };
      },
      renderer(token) {
        const inner = this.parser.parseInline(token.tokens || []);
        return `<mark class="prose-mark">${inner}</mark>`;
      },
    },
    {
      name: 'proseUnderline',
      level: 'inline',
      start(src: string) {
        return src.indexOf('++');
      },
      tokenizer(src: string) {
        const match = /^\+\+([^\s+](?:[^+]*?[^\s+])?)\+\+/.exec(src);
        if (!match) return undefined;
        return {
          type: 'proseUnderline',
          raw: match[0],
          text: match[1],
          tokens: this.lexer.inlineTokens(match[1]),
        };
      },
      renderer(token) {
        const inner = this.parser.parseInline(token.tokens || []);
        return `<u class="prose-underline">${inner}</u>`;
      },
    },
  ],
});

const CALLOUT_META: Record<string, { icon: string; label: string }> = {
  NOTE: { icon: 'info', label: 'NOTE · 附注' },
  TIP: { icon: 'lightbulb', label: 'TIP · 提示' },
  IMPORTANT: { icon: 'bookmark', label: 'IMPORTANT · 要点' },
  WARNING: { icon: 'warning', label: 'WARNING · 注意' },
  CAUTION: { icon: 'error', label: 'CAUTION · 警示' },
};

const ALLOWED_TAGS = new Set([
  'P', 'BR', 'STRONG', 'B', 'EM', 'I', 'DEL', 'S', 'MARK', 'U', 'KBD', 'SUP', 'SUB',
  'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'A', 'IMG',
  'FIGURE', 'FIGCAPTION', 'CODE', 'PRE', 'HR', 'SPAN', 'DIV', 'SECTION', 'DETAILS',
  'SUMMARY', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'INPUT',
]);

function isSafeUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
}

function sanitizeParsedHtml(rawHtml: string): string {
  if (typeof DOMParser === 'undefined') {
    // Non-browser fallback (Node unit tests): strip script/style/iframe tags and on* attributes
    return rawHtml
      .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  }

  const doc = new DOMParser().parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return '';

  const walk = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      const tag = child.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
        child.remove();
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        walk(child);
        while (child.firstChild) parent.insertBefore(child.firstChild, child);
        child.remove();
        continue;
      }

      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
          child.removeAttribute(attr.name);
          continue;
        }
        if (name === 'href' || name === 'src') {
          if (!isSafeUrl(attr.value)) {
            child.removeAttribute(attr.name);
          }
        }
      }

      if (tag === 'A') {
        const href = child.getAttribute('href') || '';
        if (href && !href.startsWith('#')) {
          child.setAttribute('target', '_blank');
          child.setAttribute('rel', 'noopener noreferrer');
          if (/^https?:\/\//i.test(href)) {
            child.classList.add('prose-ext-link');
          }
        }
      } else if (tag === 'INPUT') {
        if (child.getAttribute('type') !== 'checkbox') {
          child.remove();
          continue;
        }
        child.setAttribute('disabled', '');
      }

      walk(child);
    }
  };

  walk(root);
  return root.innerHTML;
}

function extractFootnotes(md: string): {
  body: string;
  footnotes: Array<{ id: string; index: number; text: string }>;
} {
  const lines = md.split('\n');
  const defMap = new Map<string, string>();
  const keptLines: string[] = [];
  let inFence = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      keptLines.push(line);
      continue;
    }
    if (!inFence) {
      const m = /^\[\^([a-zA-Z0-9_-]{1,24})\]:\s*(.+)$/.exec(line);
      if (m) {
        defMap.set(m[1], m[2].trim());
        continue;
      }
    }
    keptLines.push(line);
  }

  if (defMap.size === 0) {
    return { body: md, footnotes: [] };
  }

  const ordered: Array<{ id: string; index: number; text: string }> = [];
  const seen = new Map<string, number>();

  const parts = keptLines.join('\n').split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  const replaced = parts
    .map((part) => {
      if (part.startsWith('`')) return part;
      return part.replace(/\[\^([a-zA-Z0-9_-]{1,24})\]/g, (full, id: string) => {
        if (!defMap.has(id)) return full;
        let idx = seen.get(id);
        if (!idx) {
          idx = ordered.length + 1;
          seen.set(id, idx);
          ordered.push({ id, index: idx, text: defMap.get(id)! });
        }
        return `<sup class="prose-fn-ref" data-fn-id="${id}"><a href="#prose-fn-${idx}" id="prose-fnref-${idx}">[${idx}]</a></sup>`;
      });
    })
    .join('');

  return { body: replaced, footnotes: ordered };
}

function enhancePreviewHtml(html: string): string {
  let out = html;

  out = out.replace(
    /<h2>([\s\S]*?)<\/h2>/g,
    '<h2 class="prose-h2"><span class="prose-h2-badge" contenteditable="false" aria-hidden="true"><span class="prose-h2-num"></span><span class="prose-h2-part">PART</span></span><span class="prose-h2-text">$1</span></h2>'
  );

  out = out.replace(
    /<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+([^\n<]+))?(?:<br\s*\/?>|\n)?([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    (_full, rawKind: string, customTitle: string | undefined, firstBody: string, restBody: string) => {
      const kind = rawKind.toUpperCase();
      const meta = CALLOUT_META[kind] || CALLOUT_META.NOTE;
      const cleanCustom = customTitle?.trim() || '';
      const titleText = cleanCustom ? `${kind} · ${cleanCustom}` : meta.label;
      const bodyParagraph = firstBody.trim() ? `<p>${firstBody.trim()}</p>` : '';
      const customAttr = cleanCustom ? ` data-callout-title="${cleanCustom.replace(/"/g, '&quot;')}"` : '';
      return `<div class="prose-callout prose-callout-${kind.toLowerCase()}" data-callout="${kind.toLowerCase()}"${customAttr}><div class="prose-callout-header" contenteditable="false"><span class="material-symbols-outlined prose-callout-icon" aria-hidden="true">${meta.icon}</span><span class="prose-callout-title">${titleText}</span></div><div class="prose-callout-body">${bodyParagraph}${restBody}</div></div>`;
    }
  );

  out = out.replace(
    /<pre><code(?:\s+class="language-([a-zA-Z0-9_+-]+)")?>([\s\S]*?)<\/code><\/pre>/g,
    (_full, lang: string | undefined, codeInner: string) => {
      const langLabel = lang ? lang.toUpperCase() : 'TEXT';
      const clsAttr = lang ? ` class="language-${lang}"` : '';
      const langAttr = lang ? ` data-code-lang="${lang}"` : '';
      return `<div class="prose-code-card"${langAttr}><div class="prose-code-header" contenteditable="false"><span class="prose-code-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="prose-code-meta"><span class="prose-code-lang">${langLabel}</span></span></div><pre><code${clsAttr}>${codeInner}</code></pre></div>`;
    }
  );

  out = out.replace(/<table>([\s\S]*?)<\/table>/g, '<div class="prose-table-wrap"><table>$1</table></div>');

  out = out.replace(/<ul>([\s\S]*?)<\/ul>/g, (full, inner: string) => {
    if (!inner.includes('type="checkbox"')) return full;
    const enhancedInner = inner
      .replace(/<li>\s*(<input\b[^>]*checked[^>]*>)/g, '<li class="prose-task-item is-checked">$1')
      .replace(/<li>\s*(<input\b[^>]*>)/g, '<li class="prose-task-item">$1');
    return `<ul class="prose-task-list">${enhancedInner}</ul>`;
  });

  out = out.replace(/<details(\s+open(?:="[^"]*")?)?>/g, '<details class="prose-details"$1>');

  out = out.replace(/<p>\s*(<img\b[^>]*>)\s*<\/p>/g, (_full, imgTag: string) => {
    const titleMatch = /\s+title="([^"]*)"/.exec(imgTag);
    const caption = titleMatch ? titleMatch[1].trim() : '';
    const cleanImg = titleMatch ? imgTag.replace(/\s+title="[^"]*"/, '') : imgTag;
    if (caption) {
      return `<figure class="prose-figure">${cleanImg}<figcaption>${caption}</figcaption></figure>`;
    }
    return `<figure class="prose-figure">${cleanImg}</figure>`;
  });

  return out;
}

export function renderClientProseMarkdown(md: string): string {
  const normalized = String(md || '').replace(/\r\n?/g, '\n');
  if (!normalized.trim()) return '';
  const { body, footnotes } = extractFootnotes(normalized);
  const rawHtml = clientProseMarked.parse(body, { async: false }) as string;
  const clean = sanitizeParsedHtml(rawHtml);
  let enhanced = enhancePreviewHtml(clean);

  if (footnotes.length > 0) {
    const itemsHtml = footnotes
      .map((fn) => {
        const fnRaw = clientProseMarked.parseInline(fn.text, { async: false }) as string;
        const fnClean = sanitizeParsedHtml(fnRaw);
        return `<li id="prose-fn-${fn.index}" class="prose-fn-item" data-fn-id="${fn.id}"><span class="prose-fn-num" contenteditable="false">[${fn.index}]</span><span class="prose-fn-text">${fnClean}</span><a href="#prose-fnref-${fn.index}" class="prose-fn-back" contenteditable="false" aria-label="返回正文">↩</a></li>`;
      })
      .join('');
    enhanced += `<section class="prose-footnotes" aria-label="脚注"><div class="prose-footnotes-title" contenteditable="false">脚注 · NOTES</div><ol class="prose-footnotes-list">${itemsHtml}</ol></section>`;
  }

  return enhanced;
}

function serializeInline(node: Node): string {
  if (node.nodeType === 3) {
    return (node.nodeValue || '').replace(/\u200B/g, '');
  }
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const tag = el.tagName;

  if (el.classList?.contains('prose-h2-badge') || el.classList?.contains('prose-fn-back')) {
    return '';
  }
  if (tag === 'BR') return '\n';
  if (tag === 'IMG') {
    const alt = el.getAttribute('alt') || '';
    const src = el.getAttribute('src') || '';
    const title = (el.getAttribute('title') || '').trim();
    if (!src) return '';
    return title ? `![${alt}](${src} "${title.replace(/"/g, '\\"')}")` : `![${alt}](${src})`;
  }
  if (tag === 'CODE') {
    const raw = (el.textContent || '').replace(/\u200B/g, '');
    return raw.includes('`') ? `\`\` ${raw} \`\`` : `\`${raw}\``;
  }
  if (tag === 'KBD') {
    const inner = (el.textContent || '').trim();
    return inner ? `<kbd>${inner}</kbd>` : '';
  }
  if (tag === 'SUP') {
    const fnId = el.getAttribute('data-fn-id');
    if (fnId) return `[^${fnId}]`;
    const inner = Array.from(el.childNodes).map(serializeInline).join('');
    return inner ? `<sup>${inner}</sup>` : '';
  }
  if (tag === 'SUB') {
    const inner = Array.from(el.childNodes).map(serializeInline).join('');
    return inner ? `<sub>${inner}</sub>` : '';
  }

  const inner = Array.from(el.childNodes).map(serializeInline).join('');

  if (tag === 'MARK') return inner ? `==${inner}==` : '';
  if (tag === 'U') return inner ? `++${inner}++` : '';
  if (tag === 'STRONG' || tag === 'B') return inner ? `**${inner}**` : '';
  if (tag === 'EM' || tag === 'I') return inner ? `*${inner}*` : '';
  if (tag === 'DEL' || tag === 'S') return inner ? `~~${inner}~~` : '';
  if (tag === 'A') {
    const href = el.getAttribute('href') || '';
    if (!href) return inner;
    return `[${inner || href}](${href})`;
  }
  return inner;
}

function serializeList(listEl: HTMLElement, indent = 0): string {
  const isOrdered = listEl.tagName === 'OL';
  const pad = '  '.repeat(indent);
  const items: string[] = [];
  let orderIdx = 1;

  for (const child of Array.from(listEl.children)) {
    if (child.tagName !== 'LI') continue;
    const li = child as HTMLElement;
    const checkbox = li.querySelector(':scope > input[type="checkbox"]') as HTMLInputElement | null;
    const marker = checkbox
      ? checkbox.checked || checkbox.hasAttribute('checked')
        ? '- [x] '
        : '- [ ] '
      : isOrdered
        ? `${orderIdx++}. `
        : '- ';

    const inlineParts: string[] = [];
    const nestedLists: string[] = [];
    for (const node of Array.from(li.childNodes)) {
      if (node.nodeType === 1) {
        const subEl = node as HTMLElement;
        if (subEl.tagName === 'INPUT') continue;
        if (subEl.tagName === 'UL' || subEl.tagName === 'OL') {
          nestedLists.push(serializeList(subEl, indent + 1));
          continue;
        }
        if (subEl.tagName === 'P') {
          inlineParts.push(Array.from(subEl.childNodes).map(serializeInline).join('').trim());
          continue;
        }
      }
      inlineParts.push(serializeInline(node));
    }
    const lineText = inlineParts.join('').replace(/^\s+/, '').trimEnd();
    let entry = `${pad}${marker}${lineText}`;
    if (nestedLists.length > 0) {
      entry += `\n${nestedLists.join('\n')}`;
    }
    items.push(entry);
  }
  return items.join('\n');
}

function serializeTable(tableEl: HTMLElement): string {
  const rows = Array.from(tableEl.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const readCells = (tr: Element) =>
    Array.from(tr.children)
      .filter((c) => c.tagName === 'TH' || c.tagName === 'TD')
      .map((cell) => ({
        text: Array.from(cell.childNodes).map(serializeInline).join('').replace(/\n/g, ' ').replace(/\|/g, '\\|').trim(),
        align: (cell.getAttribute('align') || '').toLowerCase(),
      }));

  const headerCells = readCells(rows[0]);
  if (headerCells.length === 0) return '';

  const headerLine = `| ${headerCells.map((c) => c.text).join(' | ')} |`;
  const sepLine = `| ${headerCells
    .map((c) => (c.align === 'center' ? ':---:' : c.align === 'right' ? '---:' : c.align === 'left' ? ':---' : '---'))
    .join(' | ')} |`;

  const bodyLines = rows.slice(1).map((tr) => {
    const cells = readCells(tr);
    return `| ${cells.map((c) => c.text).join(' | ')} |`;
  });

  return [headerLine, sepLine, ...bodyLines].join('\n');
}

function serializeBlocks(container: Element): string {
  const blocks: string[] = [];
  let inlineBuf = '';

  const flushInline = () => {
    const cleaned = inlineBuf.replace(/^\n+|\n+$/g, '');
    if (cleaned.trim()) blocks.push(cleaned);
    inlineBuf = '';
  };

  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === 3) {
      inlineBuf += (node.nodeValue || '').replace(/\u200B/g, '');
      continue;
    }
    if (node.nodeType !== 1) continue;
    const el = node as HTMLElement;
    const tag = el.tagName;

    if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
      flushInline();
      const level = Number(tag.slice(1));
      const textEl = tag === 'H2' ? el.querySelector('.prose-h2-text') || el : el;
      const text = Array.from(textEl.childNodes).map(serializeInline).join('').trim();
      if (text) blocks.push(`${'#'.repeat(level)} ${text}`);
      continue;
    }

    if (tag === 'HR') {
      flushInline();
      blocks.push('---');
      continue;
    }

    if (el.classList.contains('prose-callout')) {
      flushInline();
      const kind = (el.getAttribute('data-callout') || 'note').toUpperCase();
      const customTitle = el.getAttribute('data-callout-title') || '';
      const bodyEl = el.querySelector('.prose-callout-body');
      const bodyMd = bodyEl ? serializeBlocks(bodyEl) : '';
      const header = customTitle ? `> [!${kind}] ${customTitle}` : `> [!${kind}]`;
      const quotedBody = bodyMd
        ? bodyMd
            .split('\n')
            .map((line) => (line ? `> ${line}` : '>'))
            .join('\n')
        : '';
      blocks.push(quotedBody ? `${header}\n${quotedBody}` : header);
      continue;
    }

    if (el.classList.contains('prose-code-card') || tag === 'PRE') {
      flushInline();
      const codeEl = el.querySelector('pre > code') || el.querySelector('code');
      const cls = codeEl?.getAttribute('class') || '';
      const lang = el.getAttribute('data-code-lang') || (/language-([a-zA-Z0-9_+-]+)/.exec(cls)?.[1] || '');
      const rawCode = (codeEl?.textContent || el.textContent || '').replace(/\n$/, '');
      blocks.push(`\`\`\`${lang}\n${rawCode}\n\`\`\``);
      continue;
    }

    if (el.classList.contains('prose-table-wrap') || tag === 'TABLE') {
      flushInline();
      const tbl = tag === 'TABLE' ? el : (el.querySelector('table') as HTMLElement | null);
      if (tbl) {
        const md = serializeTable(tbl);
        if (md) blocks.push(md);
      }
      continue;
    }

    if (tag === 'UL' || tag === 'OL') {
      flushInline();
      const md = serializeList(el, 0);
      if (md) blocks.push(md);
      continue;
    }

    if (tag === 'BLOCKQUOTE') {
      flushInline();
      const inner = serializeBlocks(el);
      if (inner) {
        blocks.push(
          inner
            .split('\n')
            .map((line) => (line ? `> ${line}` : '>'))
            .join('\n')
        );
      }
      continue;
    }

    if (tag === 'DETAILS') {
      flushInline();
      const summaryEl = el.querySelector(':scope > summary');
      const summaryText = summaryEl ? Array.from(summaryEl.childNodes).map(serializeInline).join('').trim() : '';
      const bodyNodes = Array.from(el.childNodes).filter((n) => n !== summaryEl);
      const tempWrapper = el.ownerDocument.createElement('div');
      for (const bn of bodyNodes) tempWrapper.appendChild(bn.cloneNode(true));
      const innerMd = serializeBlocks(tempWrapper);
      blocks.push(`<details>\n<summary>${summaryText}</summary>\n\n${innerMd}\n</details>`);
      continue;
    }

    if (tag === 'FIGURE') {
      flushInline();
      const img = el.querySelector('img');
      const alt = img?.getAttribute('alt') || '';
      const cap = el.querySelector('figcaption')?.textContent?.trim() || '';
      const src = img?.getAttribute('src') || '';
      if (src) {
        blocks.push(cap ? `![${alt}](${src} "${cap.replace(/"/g, '\\"')}")` : `![${alt}](${src})`);
      }
      continue;
    }

    if (el.classList.contains('prose-footnotes')) {
      flushInline();
      const fnLines: string[] = [];
      for (const li of Array.from(el.querySelectorAll('li.prose-fn-item'))) {
        const id = li.getAttribute('data-fn-id');
        const textEl = li.querySelector('.prose-fn-text');
        const text = textEl ? Array.from(textEl.childNodes).map(serializeInline).join('').trim() : '';
        if (id && text) fnLines.push(`[^${id}]: ${text}`);
      }
      if (fnLines.length > 0) blocks.push(fnLines.join('\n'));
      continue;
    }

    if (tag === 'P' || tag === 'DIV') {
      flushInline();
      const text = Array.from(el.childNodes).map(serializeInline).join('').replace(/\u00A0/g, ' ');
      if (text.trim() && text !== '\n') {
        blocks.push(text.replace(/^\n+|\n+$/g, ''));
      }
      continue;
    }

    inlineBuf += serializeInline(el);
  }

  flushInline();
  return blocks
    .join('\n\n')
    .replace(/\r\n?/g, '\n')
    .replace(/====/g, '')
    .replace(/\+\+\+\+/g, '')
    .replace(/\*\*\*\*/g, '');
}

export function proseDomToMarkdown(root: HTMLElement): string {
  return serializeBlocks(root);
}
