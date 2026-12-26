import crypto from 'node:crypto';
import { sha256Hex, signHmacToken, verifyHmacToken } from '../storage/crypto';
import { normalizeIpAddress } from './ip-geo';

export const PORCH_POW_DIFFICULTY = 13; // ~8,192 SHA-256 hashes (~30-60ms silently in browser, high cost for bulk bot floods)
const MIN_HUMAN_DWELL_MS = 1400; // Opening porch -> clicking enter -> typing name -> knocking takes >2.5s for real humans
const TICKET_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours

interface PorchVisitTicket extends Record<string, unknown> {
  kind: 'porch_visit';
  ipHash: string;
  issuedAt: number;
  nonce: string;
  diff: number;
}

interface PorchKnockToken extends Record<string, unknown> {
  kind: 'porch_knock';
  nameNorm: string;
  ipHash: string;
  issuedAt: number;
  verifiedAt: number;
  nonce: string;
  diff: number;
}

// Bounded memory ring-set of consumed knock nonces to block replay attacks
const consumedNonces = new Set<string>();
const MAX_CONSUMED_NONCES = 4000;

function rememberConsumedNonce(nonce: string): void {
  if (consumedNonces.size >= MAX_CONSUMED_NONCES) {
    const oldest = consumedNonces.values().next().value;
    if (oldest) consumedNonces.delete(oldest);
  }
  consumedNonces.add(nonce);
}

function hashIpFingerprint(ip: string): string {
  return sha256Hex(`porch-ip:${normalizeIpAddress(ip)}`).slice(0, 16);
}

/**
 * Counts leading zero bits of a SHA-256 digest buffer.
 */
export function hasLeadingZeroBits(input: string, difficultyBits: number): boolean {
  if (difficultyBits <= 0) return true;
  const digest = crypto.createHash('sha256').update(input).digest();
  let zeroBits = 0;

  for (let i = 0; i < digest.length; i++) {
    const byte = digest[i];
    if (byte === 0) {
      zeroBits += 8;
      if (zeroBits >= difficultyBits) return true;
    } else {
      zeroBits += Math.clz32(byte) - 24;
      return zeroBits >= difficultyBits;
    }
  }
  return zeroBits >= difficultyBits;
}

/**
 * Issued during SSR of `/` (`index.astro`).
 */
export function createPorchVisitChallenge(
  clientIp: string,
  difficulty = PORCH_POW_DIFFICULTY
): { ticket: string; nonce: string; difficulty: number } {
  const nonce = crypto.randomBytes(10).toString('hex');
  const payload: PorchVisitTicket = {
    kind: 'porch_visit',
    ipHash: hashIpFingerprint(clientIp),
    issuedAt: Date.now(),
    nonce,
    diff: difficulty,
  };
  return {
    ticket: signHmacToken(payload, 'guest'),
    nonce,
    difficulty,
  };
}

/**
 * Validates internal redirect path and blocks open-redirect bypasses such as `//evil.com`,
 * `/\evil.com`, control characters, or external schemes.
 */
export function sanitizeInternalRedirect(
  raw: string | null | undefined,
  fallback = '/timeline'
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'http://sanctuary.internal');
    if (
      parsed.origin !== 'http://sanctuary.internal' ||
      parsed.pathname.startsWith('//') ||
      parsed.pathname.includes('\\')
    ) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Validates guest name format and blocks URLs, HTML tags, control chars, or script garbage.
 */
export function validateGuestNameHygiene(rawName: string): {
  valid: boolean;
  cleaned: string;
  reason?: string;
} {
  const cleaned = (rawName || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { valid: false, cleaned: '', reason: '请输入您的名字' };
  }
  if (cleaned.length > 24) {
    return { valid: false, cleaned, reason: '名字请控制在 24 个字符以内' };
  }
  // Reject control characters, HTML brackets, URLs, or slash paths
  if (
    /[\u0000-\u001F\u007F<>\\/]/.test(cleaned) ||
    /(https?:\/\/|www\.|\.com\b|\.net\b|\.org\b|\.cn\b|@)/i.test(cleaned)
  ) {
    return { valid: false, cleaned, reason: '请填写日常真实称呼，勿含链接或特殊符号' };
  }
  // Must contain at least one Chinese character or ASCII letter
  if (!/[\p{Script=Han}a-zA-Z]/u.test(cleaned)) {
    return { valid: false, cleaned, reason: '请输入有效的中文或英文名字' };
  }
  return { valid: true, cleaned };
}

/**
 * Exchanges a valid `porch_visit` ticket (after whitelist miss on `/api/porch/verify`)
 * for a bound `porch_knock` token tied to that exact normalized name, IP, and PoW nonce.
 */
export function issueKnockTokenFromVisitTicket(
  visitTicket: string | undefined,
  clientIp: string,
  normalizedName: string
): { knockToken: string; nonce: string; difficulty: number } | null {
  if (!visitTicket) return null;
  const parsed = verifyHmacToken<PorchVisitTicket>(visitTicket, 'guest');
  if (!parsed || parsed.kind !== 'porch_visit') return null;

  const now = Date.now();
  if (typeof parsed.issuedAt !== 'number' || now - parsed.issuedAt > TICKET_MAX_AGE_MS) {
    return null;
  }
  if (parsed.ipHash !== hashIpFingerprint(clientIp)) {
    return null;
  }

  const diff = typeof parsed.diff === 'number' ? parsed.diff : PORCH_POW_DIFFICULTY;
  const payload: PorchKnockToken = {
    kind: 'porch_knock',
    nameNorm: normalizedName,
    ipHash: parsed.ipHash,
    issuedAt: parsed.issuedAt,
    verifiedAt: now,
    nonce: parsed.nonce,
    diff,
  };

  return {
    knockToken: signHmacToken(payload, 'guest'),
    nonce: parsed.nonce,
    difficulty: diff,
  };
}

/**
 * Verifies `/api/porch/knock` anti-script gates:
 * 1. Valid HMAC `knockToken` issued by `/api/porch/verify`
 * 2. Matching client IP fingerprint & normalized name
 * 3. Human dwell time >= 1.4s since loading `/`
 * 4. Single-use nonce (blocks token replay loops)
 * 5. Valid Web-Crypto SHA-256 Proof-of-Work (`SHA256(nonce + ":" + powSolution)` has `diff` leading zero bits)
 */
export function verifyKnockAntiBotGate(params: {
  knockToken?: string;
  powSolution?: string;
  clientIp: string;
  normalizedName: string;
}): { passed: boolean; reason?: string } {
  const { knockToken, powSolution, clientIp, normalizedName } = params;
  if (!knockToken || !powSolution || typeof powSolution !== 'string' || powSolution.length > 64) {
    return { passed: false, reason: 'missing_token_or_pow' };
  }

  const parsed = verifyHmacToken<PorchKnockToken>(knockToken, 'guest');
  if (!parsed || parsed.kind !== 'porch_knock') {
    return { passed: false, reason: 'invalid_knock_token' };
  }

  const now = Date.now();
  if (typeof parsed.issuedAt !== 'number' || now - parsed.issuedAt > TICKET_MAX_AGE_MS) {
    return { passed: false, reason: 'expired_ticket' };
  }

  if (now - parsed.issuedAt < MIN_HUMAN_DWELL_MS) {
    return { passed: false, reason: 'too_fast_bot_timing' };
  }

  if (parsed.ipHash !== hashIpFingerprint(clientIp)) {
    return { passed: false, reason: 'ip_mismatch' };
  }

  if (parsed.nameNorm !== normalizedName) {
    return { passed: false, reason: 'name_mismatch' };
  }

  if (!parsed.nonce || consumedNonces.has(parsed.nonce)) {
    return { passed: false, reason: 'replayed_nonce' };
  }

  const diff = typeof parsed.diff === 'number' ? parsed.diff : PORCH_POW_DIFFICULTY;
  const powInput = `${parsed.nonce}:${powSolution}`;
  if (!hasLeadingZeroBits(powInput, diff)) {
    return { passed: false, reason: 'invalid_pow' };
  }

  rememberConsumedNonce(parsed.nonce);
  return { passed: true };
}
