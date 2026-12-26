import type { APIRoute } from 'astro';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { DATA_PATHS } from '../../lib/env';
import { indexEngine } from '../../lib/storage/index-engine';

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/plain; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
};

export const GET: APIRoute = async ({ params, request, url, locals }) => {
  const relPath = params.path || '';
  if (!relPath || relPath.includes('\0')) {
    return new Response('Bad Request', { status: 400 });
  }

  // Hotlink Referer check (allow empty referer for direct browser/iOS Safari Range media fetches, block foreign origins)
  const referer = request.headers.get('referer');
  if (referer) {
    try {
      const refUrl = new URL(referer);
      const reqHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
      if (reqHost && refUrl.host !== reqHost) {
        return new Response('Forbidden (Hotlink Blocked)', { status: 403 });
      }
    } catch {
      // Ignore malformed referer
    }
  }

  const rootDir = path.resolve(DATA_PATHS.mediaDir);
  const fullPath = path.resolve(rootDir, relPath);
  if (!fullPath.startsWith(rootDir + path.sep)) {
    return new Response('Forbidden', { status: 403 });
  }

  // Enforce 100% invisibility using the canonical resolved relative path so `/media//...` or `/media/2026/./...` cannot bypass private checks
  await indexEngine.ensureReady();
  const canonicalRel = path.relative(rootDir, fullPath).split(path.sep).join('/');
  const normalizedMediaSrc = `/media/${canonicalRel}`;
  if (!locals.isAdmin && indexEngine.isRestrictedPrivateMedia(normalizedMediaSrc)) {
    return new Response('Not Found', { status: 404 });
  }

  let stat: Awaited<ReturnType<typeof fsp.stat>>;
  try {
    stat = await fsp.stat(fullPath);
    if (!stat.isFile()) {
      return new Response('Not Found', { status: 404 });
    }
  } catch {
    return new Response('Not Found', { status: 404 });
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;

  const mediaSandboxCsp =
    "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox";

  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'Content-Security-Policy': mediaSandboxCsp,
      },
    });
  }

  const rangeHeader = request.headers.get('range');
  const totalSize = stat.size;

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [startStr, endStr] = rangeHeader.replace(/bytes=/, '').split('-');
    const start = Number.parseInt(startStr, 10);
    const end = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;

    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      end >= totalSize ||
      start > end
    ) {
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${totalSize}`,
        },
      });
    }

    const chunkSize = end - start + 1;
    const nodeStream = fs.createReadStream(fullPath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new Response(webStream, {
      status: 206,
      headers: {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        ETag: etag,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'Content-Security-Policy': mediaSandboxCsp,
      },
    });
  }

  const nodeStream = fs.createReadStream(fullPath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;
  const forceDownload = url.searchParams.get('download') === '1';
  const downloadName = (url.searchParams.get('name') || path.basename(fullPath))
    .replace(/[\r\n"]/g, '')
    .slice(0, 120);

  const headers: Record<string, string> = {
    'Content-Type': contentType,
    'Content-Length': String(totalSize),
    'Accept-Ranges': 'bytes',
    ETag: etag,
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Security-Policy': mediaSandboxCsp,
  };
  if (forceDownload) {
    headers['Content-Disposition'] =
      `attachment; filename="download${ext}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
  }

  return new Response(webStream, {
    status: 200,
    headers,
  });
};
