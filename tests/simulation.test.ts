import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import { Game, PLAYER_COUNT, type PlayerSetup } from "@/domain/Game";
import { SeededRandomSource } from "@/domain/random";
import { RulesService } from "@/domain/RulesService";
import { StandInPlayer } from "./helpers/StandInPlayer";
import { checkInvariants } from "./helpers/simulationInvariants";

// Task 2.8: whole games, played by a simple stand-in player (a test helper, NOT the Phase 6
// NPC strategy), checking after every action that the engine never breaks an invariant.

const GAME_COUNT = 1000;
const FIRST_SEED = 1;
const ROUND_CAP = 500;

type Outcome = "human_won" | "npc_won" | "human_eliminated" | "hit_round_cap";

interface GameResult {
  seed: number;
  outcome: Outcome;
  rounds: number;
  turns: number;
  finalSnapshot: unknown;
  stats: StandInPlayer["stats"];
}

/** Runs `work`, and if it fails, rethrows with the seed so the game can be replayed. */
function withSeed<T>(seed: number, work: () => T): T {
  try {
    return work();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Simulation game failed (replay with seed ${seed}): ${reason}`, { cause: error });
  }
}

/** Ten players; one random seat is the human; soldier values vary from game to game. */
function randomSetups(random: SeededRandomSource): PlayerSetup[] {
  const humanSeat = Math.floor(random.next() * PLAYER_COUNT);
  return Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    isHuman: i === humanSeat,
    country: { code: `c${i}`, name: `Country ${i}`, soldierValue: 1 + Math.floor(random.next() * 9) },
  }));
}

/** Plays one complete game from a seed. The same seed always gives the same game. */
function playGame(seed: number, roundCap = ROUND_CAP): GameResult {
  return withSeed(seed, () => {
    const decisions = new SeededRandomSource(seed);
    const dice = new SeededRandomSource(seed ^ 0x9e3779b9);
    const setups = randomSetups(decisions);
    const game = Game.create(setups, decisions);
    const startingSoldiers = setups.reduce((sum, s) => sum + s.country.soldierValue, 0);

    const eliminatedEver = new Set<string>();
    const lastRound = { value: game.round };
    const player: StandInPlayer = new StandInPlayer(
      new RulesService(),
      decisions,
      new BattleEngine(new DiceRoller(dice)),
      startingSoldiers,
      (action) => checkInvariants(game, player.expectedTotal, eliminatedEver, lastRound, roundCap, action),
    );
    const check = (action: string) =>
      checkInvariants(game, player.expectedTotal, eliminatedEver, lastRound, roundCap, action);
    check("game created");

    let turns = 0;
    while (!game.isOver && game.round <= roundCap) {
      player.playTurn(game);
      turns += 1;
      if (turns % 10 === 0) {
        const reloaded = Game.fromSnapshot(JSON.parse(JSON.stringify(game.snapshot())));
        if (JSON.stringify(reloaded.snapshot()) !== JSON.stringify(game.snapshot())) {
          throw new Error("saving and reloading the game changed it");
        }
      }
    }

    const outcome: Outcome = !game.isOver
      ? "hit_round_cap"
      : game.winnerId !== null
        ? game.getPlayer(game.winnerId).isHuman
          ? "human_won"
          : "npc_won"
        : "human_eliminated";
    return { seed, outcome, rounds: game.round, turns, finalSnapshot: game.snapshot(), stats: { ...player.stats } };
  });
}

function fingerprint(results: GameResult[]): string {
  return createHash("sha256").update(JSON.stringify(results)).digest("hex").slice(0, 16);
}

describe("simulation helpers", () => {
  it("a failure message names the seed, so the game can be replayed", () => {
    expect(() =>
      withSeed(4242, () => {
        throw new Error("boom");
      }),
    ).toThrow(/replay with seed 4242.*boom/);
  });

  it("the same seed replays exactly the same game", () => {
    const a = playGame(77);
    const b = playGame(77);
    expect(b).toEqual(a);
    expect(playGame(78).finalSnapshot).not.toEqual(a.finalSnapshot);
  });

  it("the invariant checker really catches a broken game (a soldier appearing from nowhere)", () => {
    const game = Game.create(randomSetups(new SeededRandomSource(1)), new SeededRandomSource(1));
    const real = game.countries().reduce((sum, c) => sum + c.soldiers, 0);
    expect(() => checkInvariants(game, real, new Set(), { value: 1 }, ROUND_CAP, "test")).not.toThrow();
    expect(() => checkInvariants(game, real + 1, new Set(), { value: 1 }, ROUND_CAP, "test")).toThrow(
      /soldier total is .* should be/,
    );
  });
});

describe(`simulation: ${GAME_COUNT} stand-in vs stand-in games`, () => {
  it(
    "every game finishes below the round cap and never breaks an invariant",
    () => {
      const started = performance.now();
      const results: GameResult[] = [];
      for (let i = 0; i < GAME_COUNT; i++) results.push(playGame(FIRST_SEED + i));
      const seconds = (performance.now() - started) / 1000;

      const count = (o: Outcome) => results.filter((r) => r.outcome === o).length;
      const rounds = results.map((r) => r.rounds);
      const turns = results.map((r) => r.turns);
      const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      const longest = results.reduce((a, b) => (b.rounds > a.rounds ? b : a));
      const total = (key: keyof StandInPlayer["stats"]) => results.reduce((sum, r) => sum + r.stats[key], 0);

      console.log(
        [
          "",
          `SIMULATION SUMMARY (${GAME_COUNT} games, seeds ${FIRST_SEED}..${FIRST_SEED + GAME_COUNT - 1}, round cap ${ROUND_CAP})`,
          `  finished with a winner owning all 10: ${count("human_won") + count("npc_won")}` +
            ` (human won ${count("human_won")}, an NPC won ${count("npc_won")})`,
          `  ended by the human being eliminated (A3), no single winner: ${count("human_eliminated")}`,
          `  hit the round cap: ${count("hit_round_cap")}`,
          `  game length in rounds: average ${average(rounds).toFixed(1)}, longest ${longest.rounds} (seed ${longest.seed}), shortest ${Math.min(...rounds)}`,
          `  game length in turns:  average ${average(turns).toFixed(1)}, longest ${Math.max(...turns)}`,
          `  activity: ${total("attacks")} attacks, ${total("conquests")} conquests, ${total("stoppedEarly")} stopped early,` +
            ` ${total("transfers")} transfers, ${total("refusalsChecked")} refusals checked`,
          // A short code that changes if ANY game plays out differently: proves a refactor changed nothing.
          `  fingerprint of all ${GAME_COUNT} games: ${fingerprint(results)}`,
          `  run time: ${seconds.toFixed(1)}s`,
          "",
        ].join("\n"),
      );

      const capped = results.filter((r) => r.outcome === "hit_round_cap").map((r) => r.seed);
      expect(capped, `games that hit the round cap (seeds)`).toEqual([]);
      expect(results).toHaveLength(GAME_COUNT);
      expect(seconds).toBeLessThan(60);
    },
    120_000,
  );
});
