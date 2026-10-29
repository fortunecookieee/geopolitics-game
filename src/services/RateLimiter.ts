import { createHash } from "node:crypto";
import type { RateLimitRepository } from "@/domain/ports";
import type { RateRule } from "./limits";

export interface RateVerdict {
  allowed: boolean;
  /** Whole seconds to wait, when refused. */
  retryAfterSeconds: number;
}

/**
 * Decides whether one more request is allowed. It FAILS OPEN: if the counter store errors, the request is let through
 * (and a one-line warning is logged), because a broken limiter must never lock real players out of their game.
 * The key is a hash, so no user id or IP address is written into a document id as plain text.
 */
export class RateLimiter {
  constructor(
    private readonly store: RateLimitRepository,
    private readonly now: () => number = Date.now,
    private readonly warn: (message: string) => void = (m) => console.warn(m),
  ) {}

  async check(rule: RateRule, subject: string): Promise<RateVerdict> {
    try {
      const key = `${rule.name}-${createHash("sha256").update(subject).digest("hex").slice(0, 32)}`;
      const decision = await this.store.hit(key, rule.limit, rule.windowMs, this.now());
      return { allowed: decision.allowed, retryAfterSeconds: Math.ceil(decision.retryAfterMs / 1000) };
    } catch (error) {
      this.warn(`rate limiter unavailable, letting the request through: ${error instanceof Error ? error.name : typeof error}`);
      return { allowed: true, retryAfterSeconds: 0 };
    }
  }
}
