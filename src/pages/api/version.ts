import type { APIRoute } from 'astro';
import pkg from '../../../package.json';

export const GET: APIRoute = async () => {
  return Response.json(
    {
      ok: true,
      name: 'AnyMlog',
      version: String(pkg.version || '0.0.0'),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
};
