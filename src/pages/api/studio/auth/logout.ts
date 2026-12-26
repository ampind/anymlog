import type { APIRoute } from 'astro';
import { clearAdminCookie } from '../../../../lib/auth/session';

export const POST: APIRoute = async ({ cookies }) => {
  clearAdminCookie(cookies);
  return Response.json({ ok: true });
};
