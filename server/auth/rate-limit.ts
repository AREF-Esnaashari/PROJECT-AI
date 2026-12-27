import { LOGIN_RATE_LIMIT } from '../../shared/account.js';

export type RateLimitOptions = {
  windowMs: number;
  maxFailuresPerIpAndEmail: number;
  maxFailuresPerIp: number;
};

export type LoginRateKeys = {
  ipKey: string;
  pairKey: string;
};

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

type Bucket = {
  count: number;
  resetAt: number;
};

/**
 * محدودیت نرخ ورود: پنجرهٔ ثابت در حافظهٔ همان پروسه.
 * فقط تلاش‌های ناموفق شمرده می‌شوند؛ ورود موفق سطل IP+ایمیل را پاک می‌کند
 * ولی سطل کلی IP دست نمی‌خورد تا حمله به چند ایمیل از یک IP مهار شود.
 */
export class LoginRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly options: RateLimitOptions;

  constructor(options: Partial<RateLimitOptions> = {}) {
    this.options = {
      windowMs: options.windowMs ?? LOGIN_RATE_LIMIT.windowMs,
      maxFailuresPerIpAndEmail: options.maxFailuresPerIpAndEmail ?? LOGIN_RATE_LIMIT.maxFailuresPerIpAndEmail,
      maxFailuresPerIp: options.maxFailuresPerIp ?? LOGIN_RATE_LIMIT.maxFailuresPerIp,
    };
  }

  check(keys: LoginRateKeys, nowMs: number): RateLimitDecision {
    const pair = this.activeBucket(keys.pairKey, nowMs);
    const ip = this.activeBucket(keys.ipKey, nowMs);

    let retryAt = 0;
    if (pair && pair.count >= this.options.maxFailuresPerIpAndEmail) {
      retryAt = Math.max(retryAt, pair.resetAt);
    }
    if (ip && ip.count >= this.options.maxFailuresPerIp) {
      retryAt = Math.max(retryAt, ip.resetAt);
    }

    if (retryAt > 0) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((retryAt - nowMs) / 1000)),
      };
    }
    return { allowed: true };
  }

  recordFailure(keys: LoginRateKeys, nowMs: number): void {
    this.increment(keys.pairKey, nowMs);
    this.increment(keys.ipKey, nowMs);
    this.prune(nowMs);
  }

  /** ورود موفق: سطل همان ترکیب IP + ایمیل صفر می‌شود. */
  resetPair(pairKey: string): void {
    this.buckets.delete(pairKey);
  }

  private activeBucket(key: string, nowMs: number): Bucket | undefined {
    const bucket = this.buckets.get(key);
    if (!bucket) {
      return undefined;
    }
    if (nowMs >= bucket.resetAt) {
      this.buckets.delete(key);
      return undefined;
    }
    return bucket;
  }

  private increment(key: string, nowMs: number): void {
    const bucket = this.activeBucket(key, nowMs);
    if (bucket) {
      bucket.count += 1;
    } else {
      this.buckets.set(key, { count: 1, resetAt: nowMs + this.options.windowMs });
    }
  }

  private prune(nowMs: number): void {
    if (this.buckets.size < 1000) {
      return;
    }
    for (const [key, bucket] of this.buckets) {
      if (nowMs >= bucket.resetAt) {
        this.buckets.delete(key);
      }
    }
  }
}
