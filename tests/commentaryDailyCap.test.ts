import { describe, expect, it, vi } from "vitest";
import type { CommentaryFacts } from "@/domain/commentary";
import { InMemoryEventRepository, InMemoryRateLimitRepository, InMemoryStore } from "@/data/memory";
import { CommentaryService, type CommentaryJob, type GeminiClient } from "@/services/CommentaryService";
import { RateLimiter } from "@/services/RateLimiter";
import { RATE_AI_DAILY, type RateRule } from "@/services/limits";

// The per-user daily cap on AI commentary: past it, a template line is written (the game never notices).

const facts: CommentaryFacts = { kind: "conquest", attackerName: "Brazil", defenderName: "Chile", bonusSoldiers: 2 };
const job = (seq: number): CommentaryJob => ({ seq, facts, mode: "ai" });

function setup(dailyCap?: (uid: string) => Promise<boolean>) {
  const store = new InMemoryStore();
  const events = new InMemoryEventRepository(store);
  for (const game of ["g1", "g2"]) {
    store.events.set(game, new Map([1, 2, 3, 4, 5].map((seq) => [seq, { seq, type: "battle_round", round: 1, actorId: "p3", payload: {}, createdAt: new Date() } as never])));
  }
  const gemini: GeminiClient & { calls: number } = { calls: 0, generate: async () => ((gemini.calls += 1), "Brazil takes Chile.") };
  return { service: new CommentaryService({ events, gemini, warn: vi.fn(), dailyCap }), events, gemini };
}
const sourceOf = async (events: InMemoryEventRepository, game: string, seq: number) => (await events.get(game, seq))!.commentarySource;

describe("the daily cap on AI commentary", () => {
  it("is 80 calls per user per 24 hours, above one full game's 40", () => {
    expect(RATE_AI_DAILY).toMatchObject({ limit: 80, windowMs: 86_400_000 });
  });

  it("writes template lines, and makes no Gemini call, once the owner is over the cap", async () => {
    const { service, events, gemini } = setup(async () => false);
    await service.run("g1", [job(1), job(2)], "owner-uid");
    expect(gemini.calls).toBe(0);
    expect(await sourceOf(events, "g1", 1)).toBe("template");
    expect((await events.get("g1", 1))!.commentary).toMatch(/Brazil/); // a real, readable line
  });

  it("uses Gemini while the owner is under the cap, then falls back, counting across games", async () => {
    const rule: RateRule = { name: "test-cap", limit: 3, windowMs: 86_400_000 };
    const limiter = new RateLimiter(new InMemoryRateLimitRepository());
    const { service, events, gemini } = setup(async (uid) => (await limiter.check(rule, uid)).allowed);
    await service.run("g1", [job(1), job(2)], "owner-uid");
    await service.run("g2", [job(1), job(2)], "owner-uid"); // the same person, another game
    expect(gemini.calls).toBe(3);
    expect(await sourceOf(events, "g1", 2)).toBe("ai");
    expect(await sourceOf(events, "g2", 1)).toBe("ai");
    expect(await sourceOf(events, "g2", 2)).toBe("template");
  });

  it("counts each owner on their own", async () => {
    const rule: RateRule = { name: "test-cap", limit: 1, windowMs: 86_400_000 };
    const limiter = new RateLimiter(new InMemoryRateLimitRepository());
    const { service, gemini } = setup(async (uid) => (await limiter.check(rule, uid)).allowed);
    await service.run("g1", [job(1)], "owner-uid");
    await service.run("g2", [job(1)], "other-uid");
    expect(gemini.calls).toBe(2);
  });

  it("falls back to a template line if the cap check itself throws", async () => {
    const { service, events, gemini } = setup(async () => {
      throw new Error("firestore down");
    });
    await service.run("g1", [job(1)], "owner-uid");
    expect(gemini.calls).toBe(0);
    expect(await sourceOf(events, "g1", 1)).toBe("template");
  });

  it("never asks the cap for a template-only job", async () => {
    const dailyCap = vi.fn(async () => true);
    const { service, gemini } = setup(dailyCap);
    await service.run("g1", [{ seq: 1, facts, mode: "template" }], "owner-uid");
    expect(dailyCap).not.toHaveBeenCalled();
    expect(gemini.calls).toBe(0);
  });
});
