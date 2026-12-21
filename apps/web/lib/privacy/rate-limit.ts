export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}

interface Bucket {
  timestamps: number[];
}

/**
 * Ephemeral in-memory sliding-window rate limiter.
 * Keeps no persistent logs, no cookies, and no visitor profiles.
 * Note: For multi-region serverless scale, swap backing store in Phase 7.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests = 15, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key);
    const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? now;
      this.buckets.set(key, { timestamps: recent });
      return {
        allowed: false,
        remaining: 0,
        resetMs: Math.max(0, oldest + this.windowMs - now),
      };
    }

    recent.push(now);
    this.buckets.set(key, { timestamps: recent });

    // Light opportunistic pruning so memory stays bounded.
    if (this.buckets.size > 2_000) {
      for (const [k, b] of this.buckets) {
        if (b.timestamps.every((t) => t <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      resetMs: this.windowMs,
    };
  }
}

export function getClientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip')?.trim() || 'local';
}
