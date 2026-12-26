import path from 'node:path';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import sanitizeHtml from 'sanitize-html';
import { renderMarkdownSafe } from '../markdown';
import type { FilePreviewKind } from '../storage/types';

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024; // 单文件上限 20MB
export const MAX_UPLOAD_FILES_PER_REQUEST = 20; // 单次批量上传最多 20 个文件
export const MAX_TOTAL_UPLOAD_BYTES = 60 * 1024 * 1024; // 单次批量上传总大小上限 60MB

const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_SINGLE_UNCOMPRESSED_BYTES = 10 * 1024 * 1024;
const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;

export async function inspectZipSafety(buffer: Buffer): Promise<{ safe: boolean; reason?: string; zip?: JSZip }> {
  const zip = await JSZip.loadAsync(buffer);
  const names = Object.keys(zip.files);
  if (names.length > MAX_ZIP_ENTRIES) {
    return { safe: false, reason: `压缩包条目数超出上限 (${MAX_ZIP_ENTRIES})` };
  }

  let totalUncompressed = 0;
  for (const name of names) {
    const entry = zip.files[name];
    if (!entry || entry.dir) continue;
    const rawMeta = entry as unknown as { _data?: { uncompressedSize?: number } };
    const declaredSize = Number(rawMeta._data?.uncompressedSize || 0);
    if (declaredSize > MAX_ZIP_SINGLE_UNCOMPRESSED_BYTES) {
      return { safe: false, reason: `压缩包单文件解压体积超过上限 (${name})` };
    }
    totalUncompressed += Math.max(0, declaredSize);
    if (totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES) {
      return { safe: false, reason: '压缩包总解压体积超出安全上限，疑似异常压缩炸弹' };
    }
  }
  return { safe: true, zip };
}

export const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.svg']);
export const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v']);
export const AUDIO_EXTS = new Set(['.m4a', '.mp3', '.wav', '.ogg', '.aac', '.flac']);

export const CODE_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.go', '.rs', '.java', '.kt', '.swift',
  '.c', '.cpp', '.h', '.cs', '.php', '.rb', '.sh', '.zsh', '.bash', '.sql', '.html', '.css',
  '.scss', '.json', '.yaml', '.yml', '.toml', '.xml', '.ini', '.conf', '.astro', '.vue', '.svelte',
]);

export const MARKDOWN_EXTS = new Set(['.md', '.markdown']);
export const TEXT_EXTS = new Set(['.txt', '.log']);
export const CSV_EXTS = new Set(['.csv', '.tsv']);

export interface ClassifiedAttachment {
  mediaType: 'image' | 'video' | 'audio' | 'file';
  ext: string; // e.g. ".docx"
  extLabel: string; // e.g. "DOCX"
  previewable: boolean;
  previewKind?: FilePreviewKind;
}

export function classifyUploadedFile(originalName: string, mimeType: string): ClassifiedAttachment {
  const lowerMime = (mimeType || '').toLowerCase();
  const rawExt = path.extname(originalName || '').toLowerCase();
  const ext = rawExt && /^[.][a-z0-9]{1,10}$/.test(rawExt) ? rawExt : '';
  const extLabel = (ext ? ext.slice(1) : 'FILE').toUpperCase();

  if (lowerMime.startsWith('image/') || IMAGE_EXTS.has(ext)) {
    return { mediaType: 'image', ext: ext || '.png', extLabel, previewable: true };
  }
  if (lowerMime.startsWith('audio/') || AUDIO_EXTS.has(ext) || (ext === '.webm' && lowerMime.includes('audio'))) {
    return { mediaType: 'audio', ext: ext || '.m4a', extLabel, previewable: true };
  }
  if (lowerMime.startsWith('video/') || VIDEO_EXTS.has(ext)) {
    return { mediaType: 'video', ext: ext || '.mp4', extLabel, previewable: true };
  }

  if (ext === '.pdf' || lowerMime === 'application/pdf') {
    return { mediaType: 'file', ext: '.pdf', extLabel: 'PDF', previewable: true, previewKind: 'pdf' };
  }
  if (
    ext === '.docx' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return { mediaType: 'file', ext: '.docx', extLabel: 'DOCX', previewable: true, previewKind: 'docx' };
  }
  if (MARKDOWN_EXTS.has(ext)) {
    return { mediaType: 'file', ext, extLabel: 'MD', previewable: true, previewKind: 'markdown' };
  }
  if (CSV_EXTS.has(ext)) {
    return { mediaType: 'file', ext, extLabel, previewable: true, previewKind: 'csv' };
  }
  if (CODE_EXTS.has(ext)) {
    return { mediaType: 'file', ext, extLabel, previewable: true, previewKind: 'code' };
  }
  if (TEXT_EXTS.has(ext) || lowerMime.startsWith('text/')) {
    return { mediaType: 'file', ext: ext || '.txt', extLabel, previewable: true, previewKind: 'text' };
  }

  return { mediaType: 'file', ext: ext || '.bin', extLabel, previewable: false };
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getAttachmentIconName(ext?: string, previewKind?: FilePreviewKind): string {
  const upper = (ext || '').toUpperCase();
  if (previewKind === 'pdf' || upper === 'PDF') return 'picture_as_pdf';
  if (previewKind === 'code') return 'code';
  if (previewKind === 'csv' || upper === 'XLSX' || upper === 'XLS') return 'table_chart';
  if (previewKind === 'docx' || previewKind === 'markdown' || previewKind === 'text' || upper === 'DOC') {
    return 'description';
  }
  if (upper === 'PPTX' || upper === 'PPT' || upper === 'KEY') return 'slideshow';
  if (['ZIP', 'TAR', 'GZ', 'TGZ', '7Z', 'RAR'].includes(upper)) return 'folder_zip';
  return 'attach_file';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCsvTableHtml(rawText: string, maxRows: number): string {
  const sep = rawText.includes('\t') && !rawText.includes(',') ? '\t' : ',';
  const rows = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .slice(0, maxRows)
    .map((line) => line.split(sep).map((cell) => cell.trim().replace(/^"|"$/g, '')));

  if (rows.length === 0) return '<p>空表格</p>';
  const [header, ...body] = rows;
  const ths = header.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const trs = body
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('');
  return `<table class="attachment-csv-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
}

function sanitizeDocxHtml(rawHtml: string): string {
  return sanitizeHtml(rawHtml, {
    allowedTags: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'blockquote',
      'ul', 'ol', 'li', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr',
    ],
    allowedAttributes: {},
  });
}

async function extractPptxPlainText(buffer: Buffer): Promise<string> {
  try {
    const check = await inspectZipSafety(buffer);
    if (!check.safe || !check.zip) {
      console.warn('[attachments] Blocked unsafe PPTX zip archive:', check.reason);
      return '';
    }
    const zip = check.zip;
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)/i)?.[1] || 0);
        const nb = Number(b.match(/slide(\d+)/i)?.[1] || 0);
        return na - nb;
      });
    const parts: string[] = [];
    let totalXmlChars = 0;
    for (const file of slideFiles.slice(0, 30)) {
      const xml = await zip.files[file].async('string');
      totalXmlChars += xml.length;
      if (totalXmlChars > 4 * 1024 * 1024) break;
      const texts = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g))
        .map((m) => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim())
        .filter(Boolean);
      if (texts.length > 0) {
        parts.push(`[第 ${parts.length + 1} 页] ${texts.join(' ')}`);
      }
    }
    return parts.join('\n').slice(0, 16000);
  } catch (err) {
    console.warn('[attachments] PPTX text extraction failed:', (err as Error)?.message || err);
    return '';
  }
}

export interface ParsedAttachmentContent {
  previewHtml?: string;
  previewLines?: string[];
  fullHtml?: string;
  fullText?: string;
  agentSummary?: string;
}

/**
 * Extracts both lightweight inline preview snippets (stored in Frontmatter for fast /timeline SSR)
 * and full parsed content (served on demand by /api/media/preview when clicking「展卷」).
 */
export async function parseAttachmentBuffer(
  buffer: Buffer,
  classified: ClassifiedAttachment,
  mode: 'inline' | 'full' = 'inline'
): Promise<ParsedAttachmentContent> {
  const { ext, previewKind } = classified;

  if (previewKind === 'docx') {
    try {
      const check = await inspectZipSafety(buffer);
      if (!check.safe) {
        console.warn('[attachments] Blocked unsafe DOCX zip archive:', check.reason);
        return {};
      }
      const [htmlRes, textRes] = await Promise.all([
        mammoth.convertToHtml({ buffer }),
        mammoth.extractRawText({ buffer }),
      ]);
      const fullHtml = sanitizeDocxHtml(htmlRes.value || '');
      const fullText = (textRes.value || '').trim();
      if (mode === 'full') {
        return { fullHtml, fullText };
      }
      // Keep inline snapshot compact (~1800 chars of clean HTML)
      const snippetHtml =
        fullHtml.length > 2200
          ? sanitizeDocxHtml(fullHtml.slice(0, 2200))
          : fullHtml;
      return {
        previewHtml: snippetHtml || `<p>${escapeHtml(fullText.slice(0, 500))}</p>`,
        agentSummary: fullText.slice(0, 16000),
      };
    } catch {
      return {};
    }
  }

  if (previewKind === 'markdown') {
    const fullText = buffer.toString('utf-8');
    if (mode === 'full') {
      return { fullHtml: renderMarkdownSafe(fullText), fullText };
    }
    return {
      previewHtml: renderMarkdownSafe(fullText.slice(0, 1400)),
      agentSummary: fullText.slice(0, 16000),
    };
  }

  if (previewKind === 'csv') {
    const fullText = buffer.toString('utf-8');
    if (mode === 'full') {
      return { fullHtml: renderCsvTableHtml(fullText, 200), fullText };
    }
    return {
      previewHtml: renderCsvTableHtml(fullText, 9),
      agentSummary: fullText.slice(0, 16000),
    };
  }

  if (previewKind === 'code' || previewKind === 'text') {
    const fullText = buffer.toString('utf-8');
    const lines = fullText.replace(/\r\n/g, '\n').split('\n');
    if (mode === 'full') {
      return { fullText: fullText.slice(0, 200_000) };
    }
    return {
      previewLines: lines.slice(0, 16).map((l) => l.slice(0, 160)),
      agentSummary: fullText.slice(0, 16000),
    };
  }

  if (previewKind === 'pdf') {
    return {
      agentSummary: '（PDF 文档附件，前端支持在线内嵌预览与下载）',
    };
  }

  // Non-previewable .pptx: still extract slide text for Agent editorial discussion!
  if (ext === '.pptx') {
    const slideText = await extractPptxPlainText(buffer);
    return { agentSummary: slideText || undefined };
  }

  return {};
}
