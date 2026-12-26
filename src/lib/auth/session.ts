import crypto from 'node:crypto';
import type { AstroCookies } from 'astro';
import { signHmacToken, verifyHmacToken } from '../storage/crypto';
import {
  ensureAdminConfig,
  findWhitelistedFriendRecord,
} from '../storage/config-repo';
import type { AccessControlState, AccessMode } from '../storage/types';
import { hashVisitorIpFingerprint } from './anti-crawler';

export const GUEST_COOKIE_NAME = 'mr_song_guest';
export const ADMIN_COOKIE_NAME = 'mr_song_admin';

interface GuestTokenPayload extends Record<string, unknown> {
  kind?: 'guest_session';
  mode?: AccessMode;
  name?: string;
  gver?: string;
  anonId?: string;
  pver?: number;
  iph?: string;
  exp?: number;
  iat: number;
}

interface AdminTokenPayload extends Record<string, unknown> {
  role: 'admin';
  ver: number;
  exp: number;
}

function isSecureRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto === 'https') return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

function resolveOrGenerateAnonId(cookies: AstroCookies): string {
  const raw = cookies.get(GUEST_COOKIE_NAME)?.value;
  const existing = verifyHmacToken<GuestTokenPayload>(raw, 'guest');
  if (existing && typeof existing.anonId === 'string' && /^anon_[a-z0-9]{10,24}$/.test(existing.anonId)) {
    return existing.anonId;
  }
  return `anon_${crypto.randomBytes(7).toString('hex')}`;
}

export function setGuestCookie(
  cookies: AstroCookies,
  request: Request,
  friendName: string,
  guestVersion?: string
): void {
  // 双身份互斥：签发老友 Cookie 时自动清除管理员会话，避免混合态
  clearAdminCookie(cookies);
  const ttlSec = 60 * 60 * 24 * 365; // 365 days persistent pass for friends
  const now = Date.now();
  const token = signHmacToken(
    {
      kind: 'guest_session',
      mode: 'whitelist',
      name: friendName,
      ...(guestVersion ? { gver: guestVersion } : {}),
      iat: now,
      exp: now + ttlSec * 1000,
    },
    'guest'
  );
  cookies.set(GUEST_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    maxAge: ttlSec,
  });
}

export function setPasscodeCookie(
  cookies: AstroCookies,
  request: Request,
  passcodeVersion: number
): string {
  clearAdminCookie(cookies);
  const anonId = resolveOrGenerateAnonId(cookies);
  const ttlSec = 60 * 60 * 24 * 30; // 30 days max, or immediately revoked on passcodeVersion bump
  const token = signHmacToken(
    {
      kind: 'guest_session',
      mode: 'passcode',
      anonId,
      pver: passcodeVersion,
      iat: Date.now(),
      exp: Date.now() + ttlSec * 1000,
    },
    'guest'
  );
  cookies.set(GUEST_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    maxAge: ttlSec,
  });
  return anonId;
}

export function setOpenAccessCookie(
  cookies: AstroCookies,
  request: Request,
  clientIp: string
): string {
  clearAdminCookie(cookies);
  const anonId = resolveOrGenerateAnonId(cookies);
  const ttlSec = 60 * 60 * 12; // 12 hours IP-bound anti-crawler pass
  const token = signHmacToken(
    {
      kind: 'guest_session',
      mode: 'open',
      anonId,
      iph: hashVisitorIpFingerprint(clientIp),
      iat: Date.now(),
      exp: Date.now() + ttlSec * 1000,
    },
    'guest'
  );
  cookies.set(GUEST_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    maxAge: ttlSec,
  });
  return anonId;
}

export function clearGuestCookie(cookies: AstroCookies): void {
  cookies.delete(GUEST_COOKIE_NAME, { path: '/' });
}

export interface VerifiedVisitorSession {
  authenticated: boolean;
  viewerId: string | null;
  displayName: string | null;
}

/**
 * Strictly validates visitor cookie against the CURRENT active access mode and passcode version.
 * Switching modes or updating the passcode in Studio immediately invalidates older cookies.
 */
export async function resolveVerifiedVisitor(
  cookies: AstroCookies,
  accessState: AccessControlState,
  clientIp: string
): Promise<VerifiedVisitorSession> {
  const raw = cookies.get(GUEST_COOKIE_NAME)?.value;
  const payload = verifyHmacToken<GuestTokenPayload>(raw, 'guest');
  if (!payload) {
    return { authenticated: false, viewerId: null, displayName: null };
  }

  if (payload.kind && payload.kind !== 'guest_session') {
    return { authenticated: false, viewerId: null, displayName: null };
  }

  const tokenMode: AccessMode = payload.mode || 'whitelist';
  if (tokenMode !== accessState.mode) {
    return { authenticated: false, viewerId: null, displayName: null };
  }

  if (typeof payload.exp !== 'number' || payload.exp < Date.now()) {
    return { authenticated: false, viewerId: null, displayName: null };
  }

  if (accessState.mode === 'whitelist') {
    if (typeof payload.name !== 'string' || !payload.name.trim()) {
      return { authenticated: false, viewerId: null, displayName: null };
    }
    const friendRecord = await findWhitelistedFriendRecord(payload.name);
    if (!friendRecord) {
      return { authenticated: false, viewerId: null, displayName: null };
    }
    if (payload.gver && payload.gver !== friendRecord.addedAt) {
      return { authenticated: false, viewerId: null, displayName: null };
    }
    return {
      authenticated: true,
      viewerId: friendRecord.name,
      displayName: friendRecord.name,
    };
  }

  if (accessState.mode === 'passcode') {
    if (
      typeof payload.pver !== 'number' ||
      payload.pver !== accessState.passcodeVersion ||
      typeof payload.anonId !== 'string' ||
      !payload.anonId
    ) {
      return { authenticated: false, viewerId: null, displayName: null };
    }
    return {
      authenticated: true,
      viewerId: payload.anonId,
      displayName: null,
    };
  }

  // accessState.mode === 'open'
  if (
    typeof payload.anonId !== 'string' ||
    !payload.anonId ||
    payload.iph !== hashVisitorIpFingerprint(clientIp)
  ) {
    return { authenticated: false, viewerId: null, displayName: null };
  }
  return {
    authenticated: true,
    viewerId: payload.anonId,
    displayName: null,
  };
}

/**
 * Legacy helper kept for whitelist-only checks.
 */
export async function resolveVerifiedGuest(cookies: AstroCookies): Promise<string | null> {
  const raw = cookies.get(GUEST_COOKIE_NAME)?.value;
  const payload = verifyHmacToken<GuestTokenPayload>(raw, 'guest');
  if (
    !payload ||
    (payload.kind && payload.kind !== 'guest_session') ||
    (payload.mode && payload.mode !== 'whitelist') ||
    typeof payload.exp !== 'number' ||
    payload.exp < Date.now()
  ) {
    return null;
  }
  if (typeof payload.name !== 'string' || !payload.name.trim()) {
    return null;
  }
  const rec = await findWhitelistedFriendRecord(payload.name);
  if (!rec || (payload.gver && payload.gver !== rec.addedAt)) {
    return null;
  }
  return rec.name;
}

export function setAdminCookie(
  cookies: AstroCookies,
  request: Request,
  sessionVersion: number,
  remember30Days: boolean
): void {
  // 双身份互斥：签发管理员会话时自动清除老友 Cookie，避免混合态
  clearGuestCookie(cookies);
  const ttlSec = remember30Days ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
  const token = signHmacToken(
    {
      role: 'admin',
      ver: sessionVersion,
      exp: Date.now() + ttlSec * 1000,
    },
    'admin'
  );
  cookies.set(ADMIN_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(request),
    ...(remember30Days ? { maxAge: ttlSec } : {}),
  });
}

export function clearAdminCookie(cookies: AstroCookies): void {
  cookies.delete(ADMIN_COOKIE_NAME, { path: '/' });
}

export async function resolveVerifiedAdmin(cookies: AstroCookies): Promise<boolean> {
  const raw = cookies.get(ADMIN_COOKIE_NAME)?.value;
  const payload = verifyHmacToken<AdminTokenPayload>(raw, 'admin');
  if (!payload || payload.role !== 'admin') return false;
  if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return false;

  const adminConfig = await ensureAdminConfig();
  return payload.ver === adminConfig.sessionVersion;
}
