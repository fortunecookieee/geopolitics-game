import { DiceRoller } from "./DiceRoller";
import type { RandomSource } from "./random";

export interface AttackOdds {
  /** Chance (0 to 1) that the attack runs until the defender has 0 soldiers. */
  winChance: number;
  /** Average soldiers left in the attacking country when it wins (0 if it never won). */
  meanLeftOnWin: number;
  /** Average share of the attacker's soldiers lost over the whole attack (0 to 1). */
  meanLossFraction: number;
}

/**
 * Estimates how an attack would go by playing it many times with the real dice rules (dice paired by position, the
 * higher die wins, ties kill nobody; fought until the defender has 0 or the attacker is down to 1). It uses its own
 * random source, so asking never touches the real game or the real dice.
 */
export class AttackEstimator {
  private readonly dice: DiceRoller;

  constructor(random: RandomSource) {
    this.dice = new DiceRoller(random);
  }

  estimate(attackers: number, defenders: number, trials: number): AttackOdds {
    if (attackers < 2) return { winChance: 0, meanLeftOnWin: 0, meanLossFraction: 0 };
    let wins = 0;
    let leftOnWins = 0;
    let lost = 0;
    for (let t = 0; t < trials; t++) {
      let a = attackers;
      let d = defenders;
      while (d > 0 && a > 1) {
        const count = Math.min(a - 1, d);
        const attackerDice = this.dice.roll(count);
        const defenderDice = this.dice.roll(count);
        for (let i = 0; i < count; i++) {
          if (attackerDice[i] > defenderDice[i]) d -= 1;
          else if (attackerDice[i] < defenderDice[i]) a -= 1;
        }
      }
      if (d <= 0) {
        wins += 1;
        leftOnWins += a;
      }
      lost += attackers - a;
    }
    return {
      winChance: wins / trials,
      meanLeftOnWin: wins > 0 ? leftOnWins / wins : 0,
      meanLossFraction: lost / trials / attackers,
    };
  }
}
