import { describe, expect, it } from "vitest";
import { AttackEstimator } from "@/domain/AttackEstimator";
import { SeededRandomSource } from "@/domain/random";

// The estimate plays the REAL dice rules, so its answers must match the maths of those rules.
describe("AttackEstimator", () => {
  const estimator = new AttackEstimator(new SeededRandomSource(11));

  it("2 soldiers against 1: one die each, the attacker wins 15 times in 36 (ties kill nobody, so it rolls again)", () => {
    // P(win) = p / (1 - ties/36) where p = 15/36 attacker-higher, 15/36 defender-higher, 6/36 tie -> 15/30 = 0.5
    const odds = estimator.estimate(2, 1, 40_000);
    expect(odds.winChance).toBeGreaterThan(0.48);
    expect(odds.winChance).toBeLessThan(0.52);
  });

  it("more soldiers means better odds, and a huge advantage is almost certain", () => {
    const small = estimator.estimate(4, 4, 4000).winChance;
    const big = estimator.estimate(12, 4, 4000).winChance;
    expect(big).toBeGreaterThan(small);
    expect(estimator.estimate(40, 3, 2000).winChance).toBeGreaterThan(0.99);
  });

  it("an attacker with 1 soldier cannot attack at all", () => {
    expect(estimator.estimate(1, 3, 100)).toEqual({ winChance: 0, meanLeftOnWin: 0, meanLossFraction: 0 });
  });

  it("on a win the attacker keeps at least 1 soldier, and the loss share is between 0 and 1", () => {
    const odds = estimator.estimate(6, 3, 2000);
    expect(odds.meanLeftOnWin).toBeGreaterThanOrEqual(1);
    expect(odds.meanLeftOnWin).toBeLessThanOrEqual(6);
    expect(odds.meanLossFraction).toBeGreaterThan(0);
    expect(odds.meanLossFraction).toBeLessThan(1);
  });

  it("the same seed gives the same estimate", () => {
    expect(new AttackEstimator(new SeededRandomSource(5)).estimate(7, 5, 300)).toEqual(new AttackEstimator(new SeededRandomSource(5)).estimate(7, 5, 300));
  });
});
