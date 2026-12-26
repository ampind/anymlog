import { normalizeIpAddress } from './ip-geo';

interface WindowBucket {
  timestamps: number[];
  lockedUntil?: number;
}

const MAX_RATE_BUCKETS = 4096;
const MAX_STALE_BUCKET_AGE_MS = 60 * 60 * 1000;

class SlidingWindowRateLimiter {
  private buckets = new Map<string, WindowBucket>();

  private pruneIfNeeded(now: number): void {
    if (this.buckets.size < MAX_RATE_BUCKETS) return;
    for (const [k, b] of this.buckets.entries()) {
      if (b.lockedUntil && b.lockedUntil > now) continue;
      const lastTs = b.timestamps[b.timestamps.length - 1] || 0;
      if (b.timestamps.length === 0 || now - lastTs > MAX_STALE_BUCKET_AGE_MS) {
        this.buckets.delete(k);
      }
    }
    if (this.buckets.size >= MAX_RATE_BUCKETS) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey) this.buckets.delete(oldestKey);
    }
  }

  check(
    key: string,
    maxRequests: number,
    windowMs: number,
    lockoutMs = 0
  ): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      this.pruneIfNeeded(now);
      bucket = { timestamps: [] };
      this.buckets.set(key, bucket);
    }

    if (bucket.lockedUntil && bucket.lockedUntil > now) {
      return {
        allowed: false,
        retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000),
      };
    }

    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);

    if (bucket.timestamps.length >= maxRequests) {
      if (lockoutMs > 0) {
        bucket.lockedUntil = now + lockoutMs;
        return { allowed: false, retryAfterSec: Math.ceil(lockoutMs / 1000) };
      }
      const oldest = bucket.timestamps[0] || now;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
      };
    }

    bucket.timestamps.push(now);
    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string, maxFailures: number, windowMs: number, lockoutMs: number): void {
    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      this.buckets.set(key, bucket);
    }
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);
    bucket.timestamps.push(now);
    if (bucket.timestamps.length >= maxFailures) {
      bucket.lockedUntil = now + lockoutMs;
    }
  }

  isLocked(key: string): { locked: boolean; retryAfterSec: number } {
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (bucket?.lockedUntil && bucket.lockedUntil > now) {
      return { locked: true, retryAfterSec: Math.ceil((bucket.lockedUntil - now) / 1000) };
    }
    return { locked: false, retryAfterSec: 0 };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}

export const rateLimiter = new SlidingWindowRateLimiter();

/**
 * Extracts real client IP safely behind local Nginx Proxy Manager (172.17.0.1):
 * - Prioritizes `x-real-ip` set directly by NPM to `$remote_addr` (immune to client-forged X-Forwarded-For prefixes).
 * - If only `x-forwarded-for` exists, takes the rightmost hop appended by our reverse proxy rather than the client-controlled leftmost hop.
 */
export function getClientIp(request: Request, fallbackAddress?: string): string {
  const realIp = request.headers.get('x-real-ip');
  if (realIp && realIp.trim()) {
    return normalizeIpAddress(realIp);
  }

  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (hops.length > 0) {
      return normalizeIpAddress(hops[hops.length - 1]);
    }
  }

  return normalizeIpAddress(fallbackAddress || '127.0.0.1');
}
