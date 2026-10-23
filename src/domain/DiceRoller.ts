import { MathRandomSource, type RandomSource } from "./random";

export const DIE_SIDES = 6;

export class DiceRoller {
  private readonly random: RandomSource;

  constructor(random: RandomSource = new MathRandomSource()) {
    this.random = random;
  }

  /** Rolls one six-sided die: an integer from 1 to 6. */
  rollDie(): number {
    return Math.floor(this.random.next() * DIE_SIDES) + 1;
  }

  /** Rolls `count` dice in order. The order matters: dice are paired by position. */
  roll(count: number): number[] {
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError(`Dice count must be a non-negative integer, got ${count}`);
    }
    return Array.from({ length: count }, () => this.rollDie());
  }
}
