import { applyHit, type RateDecision, type RateLimitRepository, type RateWindow } from "@/domain/ports";

/** The counters in memory, for tests and development without a database. */
export class InMemoryRateLimitRepository implements RateLimitRepository {
  readonly windows = new Map<string, RateWindow>();

  async hit(key: string, limit: number, windowMs: number, now: number): Promise<RateDecision> {
    const { decision, next } = applyHit(this.windows.get(key) ?? null, now, limit, windowMs);
    if (next) this.windows.set(key, next);
    return decision;
  }
}
