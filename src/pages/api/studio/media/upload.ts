import type { APIRoute } from 'astro';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_TOTAL_UPLOAD_BYTES,
  MAX_UPLOAD_FILES_PER_REQUEST,
} from '../../../../lib/media/attachments';
import { saveAndProcessMediaBuffer } from '../../../../lib/media/ingest';

export const POST: APIRoute = async ({ request }) => {
  try {
    const formData = await request.formData();
    const files = formData.getAll('files');
    const singleFile = formData.get('file');
    const allInputs = [...files, ...(singleFile ? [singleFile] : [])].filter(
      (f): f is File => f instanceof File && f.size > 0
    );

    if (allInputs.length === 0) {
      return Response.json({ ok: false, error: '未收到有效的附件文件' }, { status: 400 });
    }
    if (allInputs.length > MAX_UPLOAD_FILES_PER_REQUEST) {
      return Response.json(
        { ok: false, error: `单次最多上传 ${MAX_UPLOAD_FILES_PER_REQUEST} 个附件` },
        { status: 413 }
      );
    }

    let totalBytes = 0;
    for (const f of allInputs) {
      if (f.size > MAX_ATTACHMENT_BYTES) {
        return Response.json(
          { ok: false, error: `附件「${f.name}」超过 20MB 上限，请压缩后再试` },
          { status: 413 }
        );
      }
      totalBytes += f.size;
      if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
        return Response.json(
          { ok: false, error: '单次批量上传总大小超过 60MB 上限，请分批上传' },
          { status: 413 }
        );
      }
    }

    const title =
      typeof formData.get('title') === 'string' ? String(formData.get('title')) : undefined;
    const alt = typeof formData.get('alt') === 'string' ? String(formData.get('alt')) : undefined;

    const uploaded = [];
    for (const file of allInputs) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const processed = await saveAndProcessMediaBuffer({
        buffer,
        originalName: file.name || 'upload.bin',
        mimeType: file.type || 'application/octet-stream',
        title,
        alt,
      });
      uploaded.push(processed);
    }

    return Response.json({ ok: true, media: uploaded });
  } catch (err: unknown) {
    return Response.json(
      { ok: false, error: (err as Error)?.message || '附件处理失败' },
      { status: 500 }
    );
  }
};
