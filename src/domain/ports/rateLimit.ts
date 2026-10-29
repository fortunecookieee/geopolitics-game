// Rate limiting, described without naming a database. A "window" is a fixed stretch of time with a counter: the first
// request starts it, each later one adds 1, and once the stretch is over the next request starts a fresh one.

export interface RateWindow {
  /** When this window began (milliseconds since 1970). */
  start: number;
  /** Requests counted in it so far. */
  count: number;
}

export interface RateDecision {
  allowed: boolean;
  /** When refused: how long until a new window opens, in milliseconds (at least 1). */
  retryAfterMs: number;
}

/**
 * The one rule both stores use. Given the stored window (or none), says whether this request is allowed and what to
 * store. A refused request is NOT counted, so someone hammering a limit does not cause a database write each time.
 */
export function applyHit(previous: RateWindow | null, now: number, limit: number, windowMs: number): { decision: RateDecision; next: RateWindow | null } {
  if (!previous || now < previous.start || now - previous.start >= windowMs) {
    return { decision: { allowed: true, retryAfterMs: 0 }, next: { start: now, count: 1 } };
  }
  if (previous.count >= limit) {
    return { decision: { allowed: false, retryAfterMs: Math.max(1, previous.start + windowMs - now) }, next: null };
  }
  return { decision: { allowed: true, retryAfterMs: 0 }, next: { start: previous.start, count: previous.count + 1 } };
}

/** Where the counters are kept. Counters are plain numbers; they hold no game and no personal data (keys are hashed). */
export interface RateLimitRepository {
  /** Counts one request against `key` in a single all-or-nothing step and says whether it is allowed. */
  hit(key: string, limit: number, windowMs: number, now: number): Promise<RateDecision>;
}
