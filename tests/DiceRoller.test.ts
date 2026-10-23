import { describe, expect, it } from "vitest";
import { DiceRoller } from "@/domain/DiceRoller";
import { SeededRandomSource, type RandomSource } from "@/domain/random";

/** Feeds back a fixed list of values, so a test can pick exact dice. */
class ScriptedRandom implements RandomSource {
  private index = 0;
  constructor(private readonly values: number[]) {}
  next(): number {
    return this.values[this.index++ % this.values.length];
  }
}

describe("DiceRoller", () => {
  it("is repeatable: the same seed gives the same dice", () => {
    const a = new DiceRoller(new SeededRandomSource(42)).roll(50);
    const b = new DiceRoller(new SeededRandomSource(42)).roll(50);
    expect(a).toEqual(b);
  });

  it("gives different dice for different seeds", () => {
    const a = new DiceRoller(new SeededRandomSource(1)).roll(50);
    const b = new DiceRoller(new SeededRandomSource(2)).roll(50);
    expect(a).not.toEqual(b);
  });

  it("only ever returns whole numbers from 1 to 6, and uses every face", () => {
    const dice = new DiceRoller(new SeededRandomSource(7)).roll(5000);
    expect(dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6)).toBe(true);
    expect(new Set(dice).size).toBe(6);
  });

  it("is roughly fair over many rolls", () => {
    const dice = new DiceRoller(new SeededRandomSource(99)).roll(60_000);
    for (let face = 1; face <= 6; face++) {
      const share = dice.filter((d) => d === face).length / dice.length;
      expect(share).toBeGreaterThan(0.15);
      expect(share).toBeLessThan(0.18);
    }
  });

  it("maps the edges of the random range to faces 1 and 6", () => {
    const roller = new DiceRoller(new ScriptedRandom([0, 0.999999]));
    expect(roller.roll(2)).toEqual([1, 6]);
  });

  it("keeps roll order, because dice are paired by position", () => {
    const roller = new DiceRoller(new ScriptedRandom([0.5, 0, 0.9]));
    expect(roller.roll(3)).toEqual([4, 1, 6]);
  });

  it("rolls zero dice as an empty list", () => {
    expect(new DiceRoller(new SeededRandomSource(1)).roll(0)).toEqual([]);
  });

  it("rejects a bad dice count", () => {
    const roller = new DiceRoller(new SeededRandomSource(1));
    expect(() => roller.roll(-1)).toThrow(RangeError);
    expect(() => roller.roll(1.5)).toThrow(RangeError);
  });

  it("works without an injected source (live game)", () => {
    const dice = new DiceRoller().roll(10);
    expect(dice).toHaveLength(10);
  });
});
