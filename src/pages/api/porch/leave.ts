import type { APIRoute } from 'astro';
import { clearAdminCookie, clearGuestCookie } from '../../../lib/auth/session';

export const POST: APIRoute = async ({ cookies }) => {
  clearGuestCookie(cookies);
  clearAdminCookie(cookies);
  return Response.json({ ok: true });
};
