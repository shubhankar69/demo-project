import { Injectable } from '@nestjs/common';

export interface RateLimitOutcome {
  allowed: boolean;
  remaining: number;
  /** How long until the window resets, in milliseconds. */
  retryAfterMs: number;
}

interface Window {
  count: number;
  resetAt: number;
}

/** How many windows are kept before the expired ones are swept away. */
const SWEEP_THRESHOLD = 1_000;

/**
 * A fixed-window rate limiter, held in this process only.
 *
 * It is coarse on purpose. The `429 RATE_LIMITED` code is part of the
 * published contract, and this is where the contract is honoured in the
 * demo. A limiter shared across aggregator instances is a production item,
 * not a demo one.
 */
@Injectable()
export class RateLimiter {
  private readonly windows = new Map<string, Window>();

  /** Counts one request against a key and says whether it is allowed. */
  hit(key: string, limit: number, windowMs: number): RateLimitOutcome {
    const now = Date.now();

    if (this.windows.size > SWEEP_THRESHOLD) {
      this.sweep(now);
    }

    const window = this.windows.get(key);

    if (!window || window.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterMs: 0 };
    }

    window.count += 1;

    if (window.count > limit) {
      return { allowed: false, remaining: 0, retryAfterMs: window.resetAt - now };
    }

    return { allowed: true, remaining: Math.max(0, limit - window.count), retryAfterMs: 0 };
  }

  /** Forgets one key, so a caller that signs in successfully starts fresh. */
  forget(key: string): void {
    this.windows.delete(key);
  }

  /** Drops the windows that have expired. */
  private sweep(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) {
        this.windows.delete(key);
      }
    }
  }
}
