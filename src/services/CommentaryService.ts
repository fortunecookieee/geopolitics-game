import {
  COMMENTARY_JOB_BUDGET_MS,
  CommentaryTemplates,
  GEMINI_TIMEOUT_MS,
  MAX_AI_CALLS_PER_MINUTE,
  QUOTA_BREAKER_MS,
  buildUserPrompt,
  cleanModelTextFor,
  systemInstructionFor,
  type CommentaryFacts,
} from "@/domain/commentary";
import type { CommentarySource, EventRepository } from "@/domain/ports";

// Writes the commentary lines and attaches them to their events, AFTER the move has been saved and answered. It never
// throws and never holds a move up: a slow or broken Gemini just means a template line. Each event gets its line once
// (the repository refuses a second one).

/** What the service needs from Gemini. The real one is `GeminiRestClient`; tests pass a fake. */
export interface GeminiClient {
  /** Returns the model's raw text. Must give up when `signal` aborts. Throws on any failure. */
  generate(prompt: { system: string; user: string }, signal: AbortSignal): Promise<string>;
}

/** Gemini said the quota is used up (HTTP 429). The service then stops calling it for a while. */
export class GeminiQuotaError extends Error {
  constructor() {
    super("Gemini quota used up");
    this.name = "GeminiQuotaError";
  }
}

/** One line to write for one saved event. `mode: "template"` never calls Gemini. */
export interface CommentaryJob {
  seq: number;
  facts: CommentaryFacts;
  mode: "ai" | "template";
}

/** At most `limit` takes in any sliding `windowMs`. Kept in memory, so it is per server instance. */
export class SlidingWindowLimiter {
  private readonly taken: number[] = [];
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  tryTake(): boolean {
    const t = this.now();
    while (this.taken.length > 0 && t - this.taken[0] >= this.windowMs) this.taken.shift();
    if (this.taken.length >= this.limit) return false;
    this.taken.push(t);
    return true;
  }
}

export interface CommentaryServiceDeps {
  events: EventRepository;
  /** Left out when there is no key or model: every line is then a template line. */
  gemini?: GeminiClient;
  templates?: CommentaryTemplates;
  limiter?: SlidingWindowLimiter;
  timeoutMs?: number;
  jobBudgetMs?: number;
  now?: () => number;
  /** Where problems are reported. Never given anything secret. */
  warn?: (message: string) => void;
  breakerMs?: number;
  /**
   * Asks whether this game's owner may still use one more Gemini call today (and counts it). Left out: no per-user cap.
   * An answer of false, or a throw, means a template line is written instead.
   */
  dailyCap?: (ownerUid: string) => Promise<boolean>;
}

export class CommentaryService {
  private readonly events: EventRepository;
  private readonly gemini: GeminiClient | undefined;
  private readonly templates: CommentaryTemplates;
  private readonly limiter: SlidingWindowLimiter;
  private readonly timeoutMs: number;
  private readonly jobBudgetMs: number;
  private readonly now: () => number;
  private readonly warn: (message: string) => void;
  private readonly breakerMs: number;
  private readonly dailyCap: ((ownerUid: string) => Promise<boolean>) | undefined;
  /** Until this time (ms) the circuit breaker is open: no Gemini calls, template lines only. In memory, per server instance. */
  private breakerOpenUntil = 0;

  constructor(deps: CommentaryServiceDeps) {
    this.events = deps.events;
    this.gemini = deps.gemini;
    this.templates = deps.templates ?? new CommentaryTemplates();
    this.now = deps.now ?? (() => Date.now());
    this.limiter = deps.limiter ?? new SlidingWindowLimiter(MAX_AI_CALLS_PER_MINUTE, 60_000, this.now);
    this.timeoutMs = deps.timeoutMs ?? GEMINI_TIMEOUT_MS;
    this.jobBudgetMs = deps.jobBudgetMs ?? COMMENTARY_JOB_BUDGET_MS;
    this.warn = deps.warn ?? ((m) => console.warn(m));
    this.breakerMs = deps.breakerMs ?? QUOTA_BREAKER_MS;
    this.dailyCap = deps.dailyCap;
  }

  /** Writes and attaches every line, in order. Never throws. */
  async run(gameId: string, jobs: readonly CommentaryJob[], ownerUid?: string): Promise<void> {
    const deadline = this.now() + this.jobBudgetMs;
    for (const job of jobs) {
      try {
        let text: string | null = null;
        let source: CommentarySource = "template";
        if (job.mode === "ai" && this.gemini && this.now() < deadline && this.now() >= this.breakerOpenUntil && this.limiter.tryTake() && (await this.withinDailyCap(ownerUid))) {
          text = await this.askGemini(this.gemini, job.facts);
          if (text) source = "ai";
        }
        if (!text) text = this.templates.write(job.facts, job.seq);
        await this.events.attachCommentary(gameId, job.seq, text, source);
      } catch (error) {
        this.warn(`Commentary for event ${job.seq} could not be saved: ${error instanceof Error ? error.name : "error"}`);
      }
    }
  }

  /** Whether the owner still has Gemini calls left today. Never throws: a failing check means no AI line (a template instead). */
  private async withinDailyCap(ownerUid: string | undefined): Promise<boolean> {
    if (!this.dailyCap || ownerUid === undefined) return true;
    try {
      return await this.dailyCap(ownerUid);
    } catch {
      return false;
    }
  }

  /** The cleaned model text, or null on a timeout, an error or an unusable answer. */
  private async askGemini(gemini: GeminiClient, facts: CommentaryFacts): Promise<string | null> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("timeout"));
        }, this.timeoutMs);
      });
      const raw = await Promise.race([gemini.generate({ system: systemInstructionFor(facts), user: buildUserPrompt(facts) }, controller.signal), timeout]);
      return cleanModelTextFor(facts, raw);
    } catch (error) {
      if (error instanceof GeminiQuotaError) {
        this.breakerOpenUntil = this.now() + this.breakerMs; // circuit breaker: template lines until it closes
        this.warn("Gemini quota used up (429); using template lines for a while");
        return null;
      }
      // The message is not logged: it could come from a network layer that echoes the address.
      this.warn(`Gemini commentary failed (${error instanceof Error && error.message === "timeout" ? "timeout" : "error"}); using a template line`);
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
