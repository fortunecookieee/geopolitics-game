import { describe, expect, it } from "vitest";
import { ReinforcementCalculator } from "@/domain/ReinforcementCalculator";

describe("ReinforcementCalculator.reinforcements", () => {
  it("gives nothing in round 1, however many countries are held", () => {
    expect(ReinforcementCalculator.reinforcements(1, 1)).toBe(0);
    expect(ReinforcementCalculator.reinforcements(1, 5)).toBe(0);
    expect(ReinforcementCalculator.reinforcements(1, 10)).toBe(0);
  });

  it.each([
    [1, 2],
    [3, 6],
    [5, 10],
    [10, 20],
  ])("from round 2, %i countries -> %i soldiers", (countries, expected) => {
    expect(ReinforcementCalculator.reinforcements(2, countries)).toBe(expected);
  });

  it("is the same in every round from 2 onwards", () => {
    expect(ReinforcementCalculator.reinforcements(3, 4)).toBe(8);
    expect(ReinforcementCalculator.reinforcements(50, 4)).toBe(8);
  });

  it("gives an eliminated player (0 countries) nothing", () => {
    expect(ReinforcementCalculator.reinforcements(2, 0)).toBe(0);
    expect(ReinforcementCalculator.reinforcements(7, 0)).toBe(0);
  });

  it("rejects a bad round or country count with a clear message", () => {
    expect(() => ReinforcementCalculator.reinforcements(0, 3)).toThrow(/Round must be/);
    expect(() => ReinforcementCalculator.reinforcements(1.5, 3)).toThrow(RangeError);
    expect(() => ReinforcementCalculator.reinforcements(2, -1)).toThrow(/Countries controlled/);
    expect(() => ReinforcementCalculator.reinforcements(2, 2.5)).toThrow(RangeError);
  });
});

describe("ReinforcementCalculator.conquestBonus", () => {
  it.each([
    [1, 2],
    [2, 2],
    [3, 2],
    [4, 2],
    [5, 2],
    [6, 3],
    [7, 3],
    [8, 4],
    [9, 4],
  ])("soldier value %i -> bonus %i", (value, expected) => {
    expect(ReinforcementCalculator.conquestBonus(value)).toBe(expected);
  });

  it("India (9) gives 4 and the Vatican (1) gives 2", () => {
    expect(ReinforcementCalculator.conquestBonus(9)).toBe(4);
    expect(ReinforcementCalculator.conquestBonus(1)).toBe(2);
  });

  it.each([0, -1, 10, 100, 2.5, NaN])("rejects %s with a clear message", (value) => {
    expect(() => ReinforcementCalculator.conquestBonus(value)).toThrow(RangeError);
    expect(() => ReinforcementCalculator.conquestBonus(value)).toThrow(/from 1 to 9/);
  });
});
