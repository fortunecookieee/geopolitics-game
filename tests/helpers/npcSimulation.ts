import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import { Game, PLAYER_COUNT, type PlayerSetup } from "@/domain/Game";
import { PassiveNpcStrategy, type AttackReview, type NpcStrategy, type NpcTurnPlan } from "@/domain/NpcStrategy";
import { SeededRandomSource, type RandomSource } from "@/domain/random";
import { NpcTurnPlayer } from "@/services/NpcTurnPlayer";
import { TurnMechanics } from "@/services/TurnMechanics";

// TEST HELPERS ONLY: a bot that moves at random, and a loop that plays whole games with a different brain per seat.

/** Reinforces at random, sometimes moves soldiers at random, attacks a random country at random, and quits at random. */
export class RandomMoveBot implements NpcStrategy {
  constructor(private readonly random: RandomSource) {}

  planTurn(game: Game): NpcTurnPlan {
    const me = game.currentPlayerId;
    const mine = game.countriesOwnedBy(me);
    const soldiers = new Map(mine.map((c) => [c.code, c.soldiers]));
    const placed = new Map<string, number>();
    for (let i = 0; i < game.pendingReinforcements; i++) {
      const c = this.pick(mine);
      placed.set(c.code, (placed.get(c.code) ?? 0) + 1);
      soldiers.set(c.code, soldiers.get(c.code)! + 1);
    }
    const transfers: NpcTurnPlan["transfers"] = [];
    if (mine.length > 1 && this.random.next() < 0.3) {
      const from = this.pick(mine.filter((c) => soldiers.get(c.code)! >= 2));
      if (from) {
        const to = this.pick(mine.filter((c) => c.code !== from.code));
        const count = 1 + Math.floor(this.random.next() * (soldiers.get(from.code)! - 1));
        transfers.push({ from: from.code, to: to.code, count });
        soldiers.set(from.code, soldiers.get(from.code)! - count);
        soldiers.set(to.code, soldiers.get(to.code)! + count);
      }
    }
    const attackers = mine.filter((c) => soldiers.get(c.code)! >= 2);
    const enemies = game.countries().filter((c) => c.ownerId !== me);
    const attack = attackers.length > 0 && this.random.next() < 0.7 ? { from: this.pick(attackers).code, to: this.pick(enemies).code } : null;
    return {
      reason: "Moving at random.",
      reinforcements: [...placed].map(([code, count]) => ({ code, count })),
      transfers,
      attack,
      extraOnConquest: Math.floor(this.random.next() * 3),
    };
  }

  reviewAttack(): AttackReview {
    return this.random.next() < 0.85 ? { continue: true, reason: "Fighting on." } : { continue: false, reason: "Giving up at random." };
  }

  private pick<T>(items: T[]): T {
    return items[Math.min(items.length - 1, Math.floor(this.random.next() * items.length))];
  }
}

export interface SimulatedGame {
  /** The seat that holds the game's "human" role (the game ends as a loss if that seat is wiped out, rule A3). */
  humanSeat: number;
  winnerSeat: number | null;
  rounds: number;
  /** Countries each seat owns at the end. */
  countriesBySeat: number[];
}

export function randomSetups(random: RandomSource): PlayerSetup[] {
  const humanSeat = Math.floor(random.next() * PLAYER_COUNT);
  return Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    isHuman: i === humanSeat,
    country: { code: `c${i}`, name: `Country ${i}`, soldierValue: 1 + Math.floor(random.next() * 9) },
  }));
}

/**
 * Plays one whole game, every seat taking its turn through the real `NpcTurnPlayer` in strict mode (a refused step is
 * an error). `brainFor(seat)` gives the strategy for that seat.
 */
export function simulateGame(seed: number, brainFor: (seat: number, isHumanSeat: boolean, random: SeededRandomSource) => NpcStrategy, roundCap = 120): SimulatedGame {
  const random = new SeededRandomSource(seed);
  const setups = randomSetups(random);
  const humanSeat = setups.findIndex((p) => p.isHuman);
  let game = Game.create(setups, random);
  const player = new NpcTurnPlayer(new TurnMechanics(new BattleEngine(new DiceRoller(new SeededRandomSource(seed + 7919)))), true);
  const brains = Array.from({ length: PLAYER_COUNT }, (_, seat) => brainFor(seat, seat === humanSeat, new SeededRandomSource(seed * 31 + seat)));
  while (!game.isOver && game.round <= roundCap) {
    const seat = Number(game.currentPlayerId.slice(1));
    game = player.play(game, brains[seat]).game;
  }
  const countriesBySeat = Array.from({ length: PLAYER_COUNT }, (_, seat) => game.countriesOwnedBy(`p${seat}`).length);
  const winner = game.winnerId;
  return { humanSeat, winnerSeat: winner ? Number(winner.slice(1)) : null, rounds: game.round, countriesBySeat };
}

export interface Duel {
  heroCountries: number;
  botCountries: number;
  /** True when one player owned every country. */
  decided: boolean;
}

/**
 * One contest: the strategy under test (hero) and a random-move bot sit in two different seats (which seats changes
 * with the seed); the other eight seats are passive. The game ends when someone owns everything, when the game's
 * "human" seat (any of the ten, chosen by the seed) is wiped out (rule A3), or at the round cap. The hero "beats" the
 * bot when it then owns more countries.
 */
export function duelAgainstRandomBot(seed: number, makeHero: (random: SeededRandomSource) => NpcStrategy, roundCap = 150): Duel {
  const heroSeat = seed % PLAYER_COUNT;
  const botSeat = (heroSeat + 1 + ((seed * 7) % (PLAYER_COUNT - 1))) % PLAYER_COUNT;
  const result = simulateGame(
    seed,
    (seat, _isHumanSeat, random) => (seat === heroSeat ? makeHero(random) : seat === botSeat ? new RandomMoveBot(random) : new PassiveNpcStrategy()),
    roundCap,
  );
  return { heroCountries: result.countriesBySeat[heroSeat], botCountries: result.countriesBySeat[botSeat], decided: result.winnerSeat !== null };
}
