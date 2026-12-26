import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_PATHS } from '../../../lib/env';
import { indexEngine } from '../../../lib/storage/index-engine';
import {
  classifyUploadedFile,
  MAX_ATTACHMENT_BYTES,
  parseAttachmentBuffer,
} from '../../../lib/media/attachments';

export const GET: APIRoute = async ({ url, locals }) => {
  const src = (url.searchParams.get('src') || '').trim();
  const displayName = (url.searchParams.get('name') || '').trim();

  if (!src.startsWith('/media/') || src.includes('\0')) {
    return Response.json({ ok: false, error: '无效的附件路径' }, { status: 400 });
  }

  const relPath = src.slice('/media/'.length);
  const rootDir = path.resolve(DATA_PATHS.mediaDir);
  const fullPath = path.resolve(rootDir, relPath);
  if (!fullPath.startsWith(rootDir + path.sep)) {
    return Response.json({ ok: false, error: '非法路径' }, { status: 403 });
  }

  // Always check private-media isolation against the canonical resolved path
  const canonicalRel = path.relative(rootDir, fullPath).split(path.sep).join('/');
  const canonicalSrc = `/media/${canonicalRel}`;
  await indexEngine.ensureReady();
  if (!locals.isAdmin && indexEngine.isRestrictedPrivateMedia(canonicalSrc)) {
    return Response.json({ ok: false, error: '附件不存在或无权访问' }, { status: 404 });
  }

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile() || stat.size > MAX_ATTACHMENT_BYTES) {
      return Response.json({ ok: false, error: '附件不存在或超出大小限制' }, { status: 404 });
    }

    // Classify strictly by the actual stored file name on disk, never by user-supplied query `name`
    const actualFileName = path.basename(fullPath);
    const fileName = displayName || actualFileName;
    const classified = classifyUploadedFile(actualFileName, '');
    if (!classified.previewable || classified.mediaType !== 'file') {
      return Response.json({ ok: false, error: '该文件暂不支持在线预览' }, { status: 400 });
    }

    if (classified.previewKind === 'pdf') {
      return Response.json({
        ok: true,
        previewKind: 'pdf',
        src: canonicalSrc,
        name: fileName,
        ext: classified.extLabel,
      });
    }

    const buffer = await fs.readFile(fullPath);
    const parsed = await parseAttachmentBuffer(buffer, classified, 'full');

    return Response.json({
      ok: true,
      previewKind: classified.previewKind,
      src: canonicalSrc,
      name: fileName,
      ext: classified.extLabel,
      fullHtml: parsed.fullHtml || '',
      fullText: parsed.fullText || '',
    });
  } catch {
    return Response.json({ ok: false, error: '读取附件失败' }, { status: 404 });
  }
};
