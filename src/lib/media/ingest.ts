import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_PATHS } from '../env';
import { atomicWriteFile } from '../storage/atomic';
import { toShanghaiDateParts } from '../storage/posts-repo';
import type { PostMediaItem } from '../storage/types';
import {
  classifyUploadedFile,
  MAX_ATTACHMENT_BYTES,
  parseAttachmentBuffer,
} from './attachments';
import { extractAudioPeaks44, generateImageWebpThumb, probeMedia, processUploadedVideo } from './ffmpeg';

export async function saveAndProcessMediaBuffer(input: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  title?: string;
  alt?: string;
}): Promise<PostMediaItem> {
  if (input.buffer.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new Error('单个附件大小不能超过 20MB');
  }

  const { year, month } = toShanghaiDateParts(new Date().toISOString());
  const targetDir = path.join(DATA_PATHS.mediaDir, year, month);
  await fs.mkdir(targetDir, { recursive: true });

  const classified = classifyUploadedFile(input.originalName, input.mimeType);
  const rawExt = path.extname(input.originalName || '').toLowerCase();
  const baseId = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  const fileName = `${baseId}${classified.ext}`;
  const diskPath = path.join(targetDir, fileName);

  await atomicWriteFile(diskPath, input.buffer);

  if (classified.mediaType === 'audio') {
    const { duration, peaks, normalizedPath } = await extractAudioPeaks44(diskPath);
    const finalName = path.basename(normalizedPath);
    return {
      type: 'audio',
      src: `/media/${year}/${month}/${finalName}`,
      title: input.title || path.basename(input.originalName, rawExt) || '语音记录',
      duration,
      peaks,
      sizeBytes: input.buffer.byteLength,
    };
  }

  if (classified.mediaType === 'video') {
    const { posterPath, duration, width, height } = await processUploadedVideo(diskPath);
    const posterUrl = posterPath
      ? `/media/${year}/${month}/${path.basename(posterPath)}`
      : undefined;
    return {
      type: 'video',
      src: `/media/${year}/${month}/${fileName}`,
      ...(posterUrl ? { poster: posterUrl } : {}),
      ...(input.alt ? { alt: input.alt } : {}),
      ...(duration ? { duration } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      sizeBytes: input.buffer.byteLength,
    };
  }

  if (classified.mediaType === 'image') {
    const [info, thumbPath] = await Promise.all([
      probeMedia(diskPath),
      generateImageWebpThumb(diskPath),
    ]);
    const thumbSrc = thumbPath ? `/media/${year}/${month}/${path.basename(thumbPath)}` : undefined;
    return {
      type: 'image',
      src: `/media/${year}/${month}/${fileName}`,
      ...(thumbSrc ? { thumbSrc } : {}),
      name: input.originalName || fileName,
      ...(input.alt ? { alt: input.alt } : {}),
      ...(info.width ? { width: info.width } : {}),
      ...(info.height ? { height: info.height } : {}),
      sizeBytes: input.buffer.byteLength,
    };
  }

  // Generic document / code / download-only file attachment
  const parsed = await parseAttachmentBuffer(input.buffer, classified, 'inline');
  const displayName = path.basename(input.originalName || fileName).slice(0, 120);

  return {
    type: 'file',
    src: `/media/${year}/${month}/${fileName}`,
    name: displayName,
    ext: classified.extLabel,
    sizeBytes: input.buffer.byteLength,
    mimeType: input.mimeType || 'application/octet-stream',
    previewable: classified.previewable,
    ...(classified.previewKind ? { previewKind: classified.previewKind } : {}),
    ...(parsed.previewHtml ? { previewHtml: parsed.previewHtml } : {}),
    ...(parsed.previewLines ? { previewLines: parsed.previewLines } : {}),
    ...(parsed.agentSummary ? { agentSummary: parsed.agentSummary } : {}),
  };
}
