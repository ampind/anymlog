import fs from 'node:fs/promises';
import path from 'node:path';
import type { APIRoute } from 'astro';
import { DATA_PATHS } from '../../../../lib/env';

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml; charset=utf-8',
};

export const GET: APIRoute = async ({ params }) => {
  const id = (params.id || '').trim();
  const asset = (params.asset || '').trim();
  if (!/^[a-z0-9_-]{1,40}$/i.test(id) || !asset || asset.includes('..') || asset.startsWith('/')) {
    return new Response('Not Found', { status: 404 });
  }

  const isPreview = /^preview\.(png|jpg|jpeg|webp|svg)$/i.test(asset);
  const isAsset = /^assets\/[a-zA-Z0-9._-]+$/i.test(asset);
  if (!isPreview && !isAsset) {
    return new Response('Not Found', { status: 404 });
  }

  const baseDir = path.resolve(DATA_PATHS.themesDir, id);
  const filePath = path.resolve(baseDir, asset);
  if (!filePath.startsWith(baseDir + path.sep)) {
    return new Response('Forbidden', { status: 403 });
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_MAP[ext];
  if (!contentType) {
    return new Response('Unsupported Media Type', { status: 415 });
  }

  try {
    const data = await fs.readFile(filePath);
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Not Found', { status: 404 });
  }
};
