import { AttackEstimator, type AttackOdds } from "./AttackEstimator";
import type { CountryView, Game } from "./Game";
import { describeProfile, type NpcSettings } from "./npcSettings";
import { MathRandomSource, type RandomSource } from "./random";

// How an NPC chooses what to do on its turn. `ScoringNpcStrategy` is the real brain (Phase 6); `PassiveNpcStrategy` is
// kept only as a quiet opponent for tests.
// The strategy only PLANS; it never changes the game. `NpcTurnService` carries the plan out, one rule-checked step
// at a time, and records an event for each step, with `reason` shown next to the decision.

export interface NpcTurnPlan {
  /** One sentence that says why, shown to everyone. Never empty. */
  reason: string;
  /** Where to place this turn's reinforcements (must add up to at most the allowance). */
  reinforcements: { code: string; count: number }[];
  /** Soldiers to move between this NPC's own countries before attacking. */
  transfers: { from: string; to: string; count: number }[];
  /** The turn's one attack (fought until it is won, lost, or the safety limit is reached), or null for none. */
  attack: { from: string; to: string } | null;
  /** If the attack conquers, how many extra soldiers to move in from the attacking country. */
  extraOnConquest: number;
}

/** The NPC's verdict, before each dice round, on whether to keep fighting. */
export interface AttackReview {
  continue: boolean;
  /** One sentence for everyone to read. */
  reason: string;
}

export interface NpcStrategy {
  /** Plans the current player's turn. `game` is a private copy: changing it changes nothing real. */
  planTurn(game: Game): NpcTurnPlan;
  /** Asked before every dice round of the NPC's attack; "stop" ends the attack. Without it, the NPC fights on. */
  reviewAttack?(game: Game): AttackReview;
}

/**
 * A quiet opponent for tests: puts the reinforcements on the NPC's weakest country and never attacks.
 * It never ends a game by itself.
 */
export class PassiveNpcStrategy implements NpcStrategy {
  planTurn(game: Game): NpcTurnPlan {
    const owned = game.countriesOwnedBy(game.currentPlayerId);
    const weakest = [...owned].sort((a, b) => a.soldiers - b.soldiers || a.code.localeCompare(b.code))[0];
    const count = game.pendingReinforcements;
    return {
      reason: count > 0 ? `Strengthening ${weakest.name}, the weakest country, and holding position.` : "Holding position this turn.",
      reinforcements: count > 0 ? [{ code: weakest.code, count }] : [],
      transfers: [],
      attack: null,
      extraOnConquest: 0,
    };
  }
}

interface Candidate {
  from: CountryView;
  to: CountryView;
  /** Soldiers the attacking country is expected to have once reinforcements and loans have arrived. */
  attackers: number;
  odds: AttackOdds;
  gain: number;
  eliminates: boolean;
  score: number;
}

const GAIN_SCALE = 5; // the biggest conquest bonus is 4, so gain/5 stays under 1
const THREAT_RATIO = 0.5; // a country is "under threat" when it has under half the soldiers of the strongest enemy

/**
 * The real NPC brain, the same for every NPC; only its `settings` (profile and difficulty) differ.
 *
 * For every possible attack (one of my countries against one enemy country) it estimates the win chance by playing the
 * attack many times with the real dice rules, then scores it:
 *   score = win x P(win) + gain x (soldiers gained / 5) + eliminate x (takes a rival's last country)
 *           - risk x P(fail, which leaves the attacker on 1 soldier) - loss x (share of its soldiers expected to die)
 * It attacks only if the best score reaches the profile's threshold (and the win chance its minimum), and
 * during the fight stops when the odds drop below the profile's cutoff or the attacker runs low.
 * Reinforcements go where the best attack is (some to a threatened country if the profile defends), and safe
 * countries lend soldiers to the attacker, always keeping at least 1 at home.
 */
export class ScoringNpcStrategy implements NpcStrategy {
  private readonly estimator: AttackEstimator;

  constructor(
    private readonly settings: NpcSettings,
    private readonly random: RandomSource = new MathRandomSource(),
  ) {
    this.estimator = new AttackEstimator(random);
  }

  planTurn(game: Game): NpcTurnPlan {
    const s = this.settings;
    const me = game.currentPlayerId;
    const mine = game.countriesOwnedBy(me);
    const enemies = game.countries().filter((c) => c.ownerId !== me);
    const allowance = game.pendingReinforcements;
    const strongestEnemy = enemies.reduce((m, c) => Math.max(m, c.soldiers), 1);
    const threatened = s.usesLogistics ? this.mostThreatened(mine, strongestEnemy) : null;

    const defendCount = threatened ? Math.round(allowance * s.defendShare) : 0;
    const attackAllowance = allowance - defendCount;
    const lendable = new Map<string, number>(); // soldiers each country could lend to the attacker
    for (const c of mine) {
      const keep = s.usesLogistics ? Math.min(c.soldiers, 1 + Math.floor(s.homeGuard * strongestEnemy)) : c.soldiers;
      lendable.set(c.code, c.code === threatened?.code ? 0 : Math.max(0, c.soldiers - keep));
    }
    const lendableTotal = [...lendable.values()].reduce((a, b) => a + b, 0);

    const candidates: Candidate[] = [];
    for (const from of mine) {
      const attackers = from.soldiers + attackAllowance + (s.usesLogistics ? lendableTotal - (lendable.get(from.code) ?? 0) : 0);
      if (attackers < 2) continue;
      for (const to of enemies) candidates.push(this.scoreAttack(game, me, from, to, attackers));
    }
    candidates.sort((a, b) => b.score - a.score || a.from.code.localeCompare(b.from.code) || a.to.code.localeCompare(b.to.code));

    const label = describeProfile(s.profile);
    let chosen: Candidate | null = candidates.find((c) => c.score >= s.attackThreshold && c.odds.winChance >= s.minWinChance) ?? null;
    let impulse = false;
    if (this.random.next() < s.blunderChance) {
      impulse = true; // a hasty call: any attack at all, or none
      const pick = Math.floor(this.random.next() * (candidates.length + 1));
      chosen = pick < candidates.length ? candidates[pick] : null;
    }

    if (!chosen) return this.planWithoutAttack(label, allowance, mine, threatened, candidates[0], impulse);

    const reinforcements: NpcTurnPlan["reinforcements"] = [];
    if (attackAllowance > 0) reinforcements.push({ code: chosen.from.code, count: attackAllowance });
    if (defendCount > 0 && threatened) {
      if (threatened.code === chosen.from.code && reinforcements.length > 0) reinforcements[0].count += defendCount;
      else reinforcements.push({ code: threatened.code, count: defendCount });
    }
    const transfers: NpcTurnPlan["transfers"] = [];
    if (s.usesLogistics) {
      for (const c of mine) {
        const count = lendable.get(c.code) ?? 0;
        if (c.code !== chosen.from.code && count > 0) transfers.push({ from: c.code, to: chosen.from.code, count });
      }
    }
    const afterLoans = chosen.attackers;
    const pct = Math.round(chosen.odds.winChance * 100);
    const eliminates = chosen.eliminates ? ", and it is that player's last country" : "";
    const lends = transfers.length > 0 ? ` after moving in ${transfers.reduce((n, t) => n + t.count, 0)} soldiers from safe countries` : "";
    const reason =
      `${label}: ${impulse ? "On impulse, attacking" : "Attacking"} ${chosen.to.name} from ${chosen.from.name}: ${pct}% win chance, ` +
      `+${chosen.gain} soldiers on conquest${eliminates}; ${chosen.from.name} will have ${afterLoans} soldiers${lends}.`;
    return {
      reason,
      reinforcements,
      transfers,
      attack: { from: chosen.from.code, to: chosen.to.code },
      extraOnConquest: Math.max(0, Math.round(s.conquestMoveShare * (chosen.odds.meanLeftOnWin - 1))),
    };
  }

  reviewAttack(game: Game): AttackReview {
    const s = this.settings;
    const label = describeProfile(s.profile);
    const attack = game.activeAttack;
    if (!attack) return { continue: false, reason: `${label}: No attack is in progress.` };
    const from = game.getCountry(attack.attackerCode);
    const to = game.getCountry(attack.defenderCode);
    if (from.soldiers <= s.minAttackerLeft && from.soldiers > 1) {
      return { continue: false, reason: `${label}: Stopping the attack on ${to.name}: ${from.name} is down to ${from.soldiers} soldiers.` };
    }
    const chance = this.noisy(this.estimator.estimate(from.soldiers, to.soldiers, s.trials).winChance);
    if (chance < s.continueCutoff) {
      return {
        continue: false,
        reason: `${label}: Stopping the attack on ${to.name}: only a ${Math.round(chance * 100)}% chance left, ${from.name} has ${from.soldiers} soldiers against ${to.soldiers}.`,
      };
    }
    return { continue: true, reason: `${label}: Fighting on against ${to.name}: ${Math.round(chance * 100)}% win chance.` };
  }

  // ------------------------------------------------------------- helpers

  private scoreAttack(game: Game, me: string, from: CountryView, to: CountryView, attackers: number): Candidate {
    const s = this.settings;
    const odds = this.estimator.estimate(attackers, to.soldiers, s.trials);
    const winChance = this.noisy(odds.winChance);
    const gain = Math.max(2, Math.floor(to.soldierValue / 2));
    const eliminates = game.countriesOwnedBy(to.ownerId).length === 1 && to.ownerId !== me;
    const score =
      s.winWeight * winChance +
      s.gainWeight * (gain / GAIN_SCALE) +
      (eliminates ? s.eliminateWeight : 0) -
      s.riskWeight * (1 - winChance) -
      s.lossWeight * odds.meanLossFraction;
    return { from, to, attackers, odds: { ...odds, winChance }, gain, eliminates, score };
  }

  /** Easier levels misjudge the odds a little. */
  private noisy(chance: number): number {
    const error = this.settings.estimateNoise * (this.random.next() * 2 - 1);
    return Math.min(1, Math.max(0, chance + error));
  }

  private mostThreatened(mine: CountryView[], strongestEnemy: number): CountryView | null {
    const weakest = [...mine].sort((a, b) => a.soldiers - b.soldiers || a.code.localeCompare(b.code))[0];
    return weakest && weakest.soldiers < THREAT_RATIO * strongestEnemy ? weakest : null;
  }

  private planWithoutAttack(
    label: string,
    allowance: number,
    mine: CountryView[],
    threatened: CountryView | null,
    best: Candidate | undefined,
    impulse: boolean,
  ): NpcTurnPlan {
    const weakest = [...mine].sort((a, b) => a.soldiers - b.soldiers || a.code.localeCompare(b.code))[0];
    const target = threatened ?? weakest;
    const why = impulse
      ? "On impulse, holding position"
      : best
        ? `Holding position: the best attack (${best.to.name} from ${best.from.name}, ${Math.round(best.odds.winChance * 100)}% win chance) is not good enough`
        : "Holding position: no country has enough soldiers to attack";
    const where = allowance > 0 ? `; ${allowance} new soldiers go to ${target.name}, ${threatened ? "which is under threat" : "the weakest country"}` : "";
    return {
      reason: `${label}: ${why}${where}.`,
      reinforcements: allowance > 0 ? [{ code: target.code, count: allowance }] : [],
      transfers: [],
      attack: null,
      extraOnConquest: 0,
    };
  }
}
