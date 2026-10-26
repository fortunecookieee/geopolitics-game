import { describe, expect, it } from "vitest";
import { buildNpcSettings, NPC_DIFFICULTY_NAMES, NPC_PROFILE_NAMES } from "@/domain/npcSettings";
import { ScoringNpcStrategy } from "@/domain/NpcStrategy";
import { SeededRandomSource } from "@/domain/random";
import { NPC_TIME_BUDGET_MS } from "@/services/limits";
import { NpcTurnPlayer } from "@/services/NpcTurnPlayer";
import { TurnMechanics } from "@/services/TurnMechanics";
import { newGame, setOwner, setSoldiers, tweak } from "./helpers/games";

// Condition: one NPC turn, with the dice estimates, must stay far inside the 20-second NPC time budget even in the worst
// case. The board always has 10 countries, so the most attack choices is 5 countries against 5 (25 pairs); the most
// expensive board is that one with huge armies, because every estimate then plays hundreds of dice rounds.

/** p3 (the acting player) owns c0..c4 and p1 owns c5..c9 (the only two players left), every country with `soldiers`. */
function twoPlayerBoard(soldiers: number) {
  return tweak(newGame(3), (s) => {
    for (let i = 0; i < 10; i++) {
      setOwner(s, `c${i}`, i < 5 ? "p3" : "p1");
      setSoldiers(s, `c${i}`, soldiers);
    }
    s.currentSeat = 3;
    s.pendingReinforcements = 10;
  });
}

function timeOneTurn(soldiers: number, profile: (typeof NPC_PROFILE_NAMES)[number], difficulty: (typeof NPC_DIFFICULTY_NAMES)[number]): number {
  const game = twoPlayerBoard(soldiers);
  const strategy = new ScoringNpcStrategy(buildNpcSettings(profile, difficulty), new SeededRandomSource(5));
  const started = performance.now();
  new NpcTurnPlayer(new TurnMechanics(), true).play(game, strategy);
  return performance.now() - started;
}

describe("how long one NPC turn takes (planning, the dice estimates and the fight)", () => {
  it("an ordinary board takes a few milliseconds", () => {
    const ms = Math.max(...NPC_DIFFICULTY_NAMES.map((d) => timeOneTurn(8, "balanced", d)));
    console.info(`ordinary board (5 v 5 countries, 8 soldiers each), slowest difficulty: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(NPC_TIME_BUDGET_MS / 20);
  });

  it("the worst case (5 v 5 countries, 25 attack choices, 300 soldiers each, hardest level) stays far inside the budget", () => {
    const times = NPC_PROFILE_NAMES.map((p) => [p, timeOneTurn(300, p, "hard")] as const);
    console.info(`worst case, one NPC turn (budget ${NPC_TIME_BUDGET_MS} ms) -> ${times.map(([p, ms]) => `${p}: ${ms.toFixed(0)} ms`).join(", ")}`);
    for (const [, ms] of times) expect(ms).toBeLessThan(NPC_TIME_BUDGET_MS / 4);
  });
});
