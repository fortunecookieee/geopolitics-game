import { DiceRoller } from "./DiceRoller";

export type PairWinner = "attacker" | "defender" | "tie";

export interface DicePairing {
  attackerDie: number;
  defenderDie: number;
  winner: PairWinner;
}

export interface RoundResult {
  attackerDice: number[];
  defenderDice: number[];
  pairings: DicePairing[];
  attackerLosses: number;
  defenderLosses: number;
}

export type AttackOutcome = "conquered" | "failed" | "continue";

export interface AttackStepResult {
  round: RoundResult;
  attackerSoldiers: number;
  defenderSoldiers: number;
  outcome: AttackOutcome;
}

export class BattleEngine {
  private readonly dice: DiceRoller;

  constructor(dice: DiceRoller = new DiceRoller()) {
    this.dice = dice;
  }

  /** Dice per side = min(attacker soldiers - 1, defender soldiers). */
  static diceCount(attackerSoldiers: number, defenderSoldiers: number): number {
    return Math.min(attackerSoldiers - 1, defenderSoldiers);
  }

  /** Plays one round: rolls the dice (attacker first), then settles them. */
  resolveRound(attackerSoldiers: number, defenderSoldiers: number): RoundResult {
    if (!Number.isInteger(attackerSoldiers) || attackerSoldiers < 2) {
      throw new RangeError(`Attacker needs at least 2 soldiers, got ${attackerSoldiers}`);
    }
    if (!Number.isInteger(defenderSoldiers) || defenderSoldiers < 1) {
      throw new RangeError(`Defender needs at least 1 soldier, got ${defenderSoldiers}`);
    }
    const count = BattleEngine.diceCount(attackerSoldiers, defenderSoldiers);
    const attackerDice = this.dice.roll(count);
    const defenderDice = this.dice.roll(count);
    return BattleEngine.settleDice(attackerDice, defenderDice);
  }

  /**
   * Plays one round of an ongoing attack and reports the new soldier counts and
   * whether the attack is over. The attacker needs at least 2 soldiers to roll.
   */
  runAttackStep(attackerSoldiers: number, defenderSoldiers: number): AttackStepResult {
    const round = this.resolveRound(attackerSoldiers, defenderSoldiers);
    const attackerAfter = attackerSoldiers - round.attackerLosses;
    const defenderAfter = defenderSoldiers - round.defenderLosses;
    return {
      round,
      attackerSoldiers: attackerAfter,
      defenderSoldiers: defenderAfter,
      outcome: BattleEngine.outcomeFor(attackerAfter, defenderAfter),
    };
  }

  /**
   * conquered: defender has 0 left (checked first, so it wins over "failed").
   * failed:    attacker is down to 1 soldier; both sides keep their countries.
   * continue:  otherwise; the attacker may roll again or stop.
   */
  static outcomeFor(attackerSoldiers: number, defenderSoldiers: number): AttackOutcome {
    if (defenderSoldiers <= 0) return "conquered";
    if (attackerSoldiers <= 1) return "failed";
    return "continue";
  }

  /**
   * Compares dice by position (die 1 vs die 1, die 2 vs die 2). No sorting.
   * The higher die wins and the loser's side loses a soldier; a tie kills nobody.
   */
  static settleDice(attackerDice: number[], defenderDice: number[]): RoundResult {
    if (attackerDice.length !== defenderDice.length) {
      throw new RangeError("Both sides must roll the same number of dice");
    }
    const pairings = attackerDice.map((attackerDie, i): DicePairing => {
      const defenderDie = defenderDice[i];
      const winner: PairWinner =
        attackerDie > defenderDie ? "attacker" : attackerDie < defenderDie ? "defender" : "tie";
      return { attackerDie, defenderDie, winner };
    });
    return {
      attackerDice: [...attackerDice],
      defenderDice: [...defenderDice],
      pairings,
      attackerLosses: pairings.filter((p) => p.winner === "defender").length,
      defenderLosses: pairings.filter((p) => p.winner === "attacker").length,
    };
  }
}
