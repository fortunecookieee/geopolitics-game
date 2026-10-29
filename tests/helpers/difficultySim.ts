import { buildNpcSettings, NPC_PROFILE_NAMES, type NpcDifficulty } from "@/domain/npcSettings";
import { ScoringNpcStrategy } from "@/domain/NpcStrategy";
import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import { Game, PLAYER_COUNT } from "@/domain/Game";
import { SeededRandomSource } from "@/domain/random";
import { NpcTurnPlayer } from "@/services/NpcTurnPlayer";
import { TurnMechanics } from "@/services/TurnMechanics";
import { randomSetups } from "./npcSimulation";

// TEST HELPERS ONLY: plays seeded NPC-only games with one "hero" seat at one difficulty and the other nine seats at another,
// every seat using the real strategy with a random profile. Nothing here touches Firebase or Gemini.

export const MATCHUPS: readonly { hero: NpcDifficulty; others: NpcDifficulty }[] = [
  { hero: "hard", others: "easy" },
  { hero: "hard", others: "normal" },
  { hero: "normal", others: "easy" },
];

export interface MatchupResult {
  hero: NpcDifficulty;
  others: NpcDifficulty;
  games: number;
  /** Games the hero won outright (it owned all ten countries). */
  heroWins: number;
  /** Games where the hero was wiped out (a loss, rule A3). */
  heroEliminated: number;
  /** Games still going at the round cap. */
  unfinished: number;
  /** The average number of countries the hero owned at the end. */
  heroCountries: number;
}

/** A fair share for one seat out of ten. */
export const FAIR_SHARE = 1 / PLAYER_COUNT;

/**
 * The hero sits in the game's "human" seat, which rotates through all ten seats (game i uses seat i % 10), so the rules'
 * own end conditions apply: the game is won when the hero owns every country and lost (assumption A3) when the hero is wiped out.
 * Every seat, the hero's included, is played by the real NPC strategy (a random profile each) at its level.
 */
function playOne(seed: number, heroSeat: number, hero: NpcDifficulty, others: NpcDifficulty, roundCap: number) {
  const random = new SeededRandomSource(seed);
  const setups = randomSetups(random).map((p, i) => ({ ...p, isHuman: i === heroSeat }));
  let game = Game.create(setups, random);
  const player = new NpcTurnPlayer(new TurnMechanics(new BattleEngine(new DiceRoller(new SeededRandomSource(seed + 7919)))), true);
  const brains = setups.map((_, seat) => {
    const brain = new SeededRandomSource(seed * 31 + seat);
    const profile = NPC_PROFILE_NAMES[Math.min(NPC_PROFILE_NAMES.length - 1, Math.floor(brain.next() * NPC_PROFILE_NAMES.length))];
    return new ScoringNpcStrategy(buildNpcSettings(profile, seat === heroSeat ? hero : others), brain);
  });
  while (!game.isOver && game.round <= roundCap) game = player.play(game, brains[Number(game.currentPlayerId.slice(1))]).game;
  return { owned: game.countriesOwnedBy(`p${heroSeat}`).length, won: game.winnerId === `p${heroSeat}`, over: game.isOver };
}

export function runMatchup(hero: NpcDifficulty, others: NpcDifficulty, games: number, roundCap = 200, firstSeed = 1): MatchupResult {
  let wins = 0;
  let eliminated = 0;
  let countries = 0;
  for (let i = 0; i < games; i++) {
    const r = playOne(firstSeed + i, i % PLAYER_COUNT, hero, others, roundCap);
    countries += r.owned;
    if (r.won) wins++;
    else if (r.owned === 0) eliminated++;
  }
  return { hero, others, games, heroWins: wins, heroEliminated: eliminated, unfinished: games - wins - eliminated, heroCountries: countries / games };
}

const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(1)}%`;

/** A markdown table, ready to paste into the README. */
export function resultsTable(results: readonly MatchupResult[]): string {
  const rows = results.map((r) => `| 1 ${r.hero} vs 9 ${r.others} | ${r.games} | ${pct(r.heroWins, r.games)} | ${pct(r.heroEliminated, r.games)} | ${pct(r.unfinished, r.games)} | ${r.heroCountries.toFixed(2)} |`);
  return [
    "| Matchup | Games | Hero won | Hero wiped out | Unfinished | Hero's countries at end (of 10) |",
    "|---|---|---|---|---|---|",
    ...rows,
    "",
    `Fair share for one seat out of ten: ${pct(1, PLAYER_COUNT)} wins, 1.00 countries.`,
  ].join("\n");
}
