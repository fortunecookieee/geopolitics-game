import { describe, expect, it } from "vitest";
import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import { Game } from "@/domain/Game";
import { assignProfiles, buildNpcSettings } from "@/domain/npcSettings";
import { ScoringNpcStrategy } from "@/domain/NpcStrategy";
import { SeededRandomSource } from "@/domain/random";
import { RulesService } from "@/domain/RulesService";
import { NpcTurnPlayer } from "@/services/NpcTurnPlayer";
import { TurnMechanics } from "@/services/TurnMechanics";
import { StandInPlayer } from "../helpers/StandInPlayer";
import { checkInvariants } from "../helpers/simulationInvariants";
import { randomSetups } from "../helpers/npcSimulation";

// Whole games: all nine NPC seats use the REAL strategy, each with a random profile (normal difficulty); the human seat is
// played by the simple legal stand-in. Every game is seeded (a failure names its seed) and the invariant checks of the
// old simulation run after every action of every turn, the NPCs' included.

const GAME_COUNT = 1000;
const ROUND_CAP = 500;

type Outcome = "full_conquest" | "human_eliminated" | "hit_round_cap";

interface Played {
  seed: number;
  outcome: Outcome;
  rounds: number;
  humanWon: boolean;
}

/** How many soldiers an NPC turn added to or took off the board, worked out from its events (the rules' own bookkeeping). */
function soldierChange(events: { type: string; payload: Record<string, unknown> }[]): number {
  let change = 0;
  for (const e of events) {
    if (e.type === "reinforcements_placed") change += e.payload.count as number;
    if (e.type === "battle_round") change -= (e.payload.attackerLosses as number) + (e.payload.defenderLosses as number);
    if (e.type === "conquest") change += e.payload.bonusSoldiers as number;
  }
  return change;
}

function playGame(seed: number): Played {
  try {
    const decisions = new SeededRandomSource(seed);
    const dice = new SeededRandomSource(seed ^ 0x9e3779b9);
    const setups = randomSetups(decisions);
    let game = Game.create(setups, decisions);
    const profiles = assignProfiles(setups.filter((s) => !s.isHuman).map((s) => s.id), decisions);
    const brains = new Map(
      Object.entries(profiles).map(([id, profile]) => [id, new ScoringNpcStrategy(buildNpcSettings(profile, "normal"), new SeededRandomSource(seed * 131 + Number(id.slice(1))))]),
    );
    const mechanics = new TurnMechanics(new BattleEngine(new DiceRoller(dice)));
    const npcTurns = new NpcTurnPlayer(mechanics, true); // strict: an illegal planned move is an error

    const eliminatedEver = new Set<string>();
    const lastRound = { value: game.round };
    const check = (action: string) => checkInvariants(game, human.expectedTotal, eliminatedEver, lastRound, ROUND_CAP, action);
    const human = new StandInPlayer(new RulesService(), decisions, new BattleEngine(new DiceRoller(dice)), setups.reduce((n, s) => n + s.country.soldierValue, 0), check);
    check("game created");

    let turns = 0;
    while (!game.isOver && game.round <= ROUND_CAP) {
      if (game.getPlayer(game.currentPlayerId).isHuman) {
        human.playTurn(game);
      } else {
        const turn = npcTurns.play(game, brains.get(game.currentPlayerId)!);
        game = turn.game;
        human.adjustExpected(soldierChange(turn.events));
        check("npc turn");
      }
      turns += 1;
      if (turns % 10 === 0) {
        const reloaded = Game.fromSnapshot(JSON.parse(JSON.stringify(game.snapshot())));
        if (JSON.stringify(reloaded.snapshot()) !== JSON.stringify(game.snapshot())) throw new Error("saving and reloading the game changed it");
      }
    }
    const outcome: Outcome = !game.isOver ? "hit_round_cap" : game.winnerId !== null ? "full_conquest" : "human_eliminated";
    return { seed, outcome, rounds: game.round, humanWon: game.winnerId !== null && game.getPlayer(game.winnerId).isHuman };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`NPC full game failed (replay with seed ${seed}): ${reason}`, { cause: error });
  }
}

describe(`${GAME_COUNT} whole games: nine real NPCs with random profiles, a stand-in human`, () => {
  it("every game keeps every invariant, never plans an illegal move, and ends", () => {
    const started = performance.now();
    const results: Played[] = [];
    for (let seed = 1; seed <= GAME_COUNT; seed++) results.push(playGame(seed));
    const seconds = (performance.now() - started) / 1000;

    const count = (o: Outcome) => results.filter((r) => r.outcome === o).length;
    const rounds = results.map((r) => r.rounds);
    const longest = results.reduce((a, b) => (b.rounds > a.rounds ? b : a));
    console.log(
      [
        "",
        `NPC FULL-GAME SUMMARY (${GAME_COUNT} games, seeds 1..${GAME_COUNT}, round cap ${ROUND_CAP}, ${seconds.toFixed(0)} s)`,
        `  full conquest (one player owns all 10): ${count("full_conquest")} (human won ${results.filter((r) => r.humanWon).length}, an NPC won ${count("full_conquest") - results.filter((r) => r.humanWon).length})`,
        `  ended because the human was eliminated: ${count("human_eliminated")}`,
        `  hit the round cap: ${count("hit_round_cap")}`,
        `  rounds per game: average ${(rounds.reduce((a, b) => a + b, 0) / rounds.length).toFixed(1)}, longest ${longest.rounds} (seed ${longest.seed})`,
      ].join("\n"),
    );
    expect(results).toHaveLength(GAME_COUNT);
    expect(count("full_conquest") + count("human_eliminated") + count("hit_round_cap")).toBe(GAME_COUNT);
  });
});
