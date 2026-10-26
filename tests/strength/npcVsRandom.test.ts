import { describe, expect, it } from "vitest";
import { buildNpcSettings, NPC_DIFFICULTY_NAMES, NPC_PROFILE_NAMES } from "@/domain/npcSettings";
import { ScoringNpcStrategy } from "@/domain/NpcStrategy";
import { duelAgainstRandomBot } from "../helpers/npcSimulation";

// Task 6.6: the real NPC beats a random-move bot. Each of the 200 games is a contest (see `duelAgainstRandomBot`): the
// strategy and a random-move bot sit in two different seats, the other eight seats are passive, and the game runs through
// the real turn player in STRICT mode, so any illegal move the strategy plans makes the test fail. The strategy "beats"
// the bot when it owns more countries when the game ends (someone owns everything, the game's "human" seat is wiped out,
// or the 150-round cap is reached).
//
// Why not "nine random bots and the strategy, and count outright wins"? A lone one-soldier country is often wiped out in
// round 1 by whichever random bot happens to hit it first, whoever is playing it, and the game ends there (rule A3). That
// measures luck at the start, not the strategy.

const GAMES = 200;

describe("the NPC brain against a random-move bot", () => {
  it(`beats it in at least 80% of ${GAMES} games (balanced, normal), and never plans an illegal move`, () => {
    let wins = 0;
    for (let seed = 1; seed <= GAMES; seed++) {
      const duel = duelAgainstRandomBot(seed, (random) => new ScoringNpcStrategy(buildNpcSettings("balanced", "normal"), random));
      if (duel.heroCountries > duel.botCountries) wins += 1;
    }
    console.info(`balanced/normal beat the random bot in ${wins} of ${GAMES} games`);
    expect(wins / GAMES).toBeGreaterThanOrEqual(0.8);
  }, 300_000);

  // A lighter check of every profile and difficulty (a measured run of 100 games each scored 85 to 94 wins).
  it.each(NPC_PROFILE_NAMES.flatMap((p) => NPC_DIFFICULTY_NAMES.map((d) => [p, d] as const)))("%s / %s also beats it, in at least 60% of 15 games", (profile, difficulty) => {
    let wins = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const duel = duelAgainstRandomBot(seed, (random) => new ScoringNpcStrategy(buildNpcSettings(profile, difficulty), random), 80);
      if (duel.heroCountries > duel.botCountries) wins += 1;
    }
    expect(wins / 15).toBeGreaterThanOrEqual(0.6);
  }, 120_000);
});
