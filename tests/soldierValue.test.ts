import { describe, expect, it } from "vitest";
import { soldierValueFromPopulation } from "@/domain/soldierValue";

describe("soldierValueFromPopulation", () => {
  // [population, expected soldiers]: each band's upper edge, and one past it.
  it.each([
    [0, 1],
    [1, 1],
    [5_000_000, 1],
    [5_000_001, 2],
    [10_000_000, 2],
    [10_000_001, 3],
    [25_000_000, 3],
    [25_000_001, 4],
    [50_000_000, 4],
    [50_000_001, 5],
    [75_000_000, 5],
    [75_000_001, 6],
    [100_000_000, 6],
    [100_000_001, 7],
    [125_000_000, 7],
    [125_000_001, 8],
    [150_000_000, 8],
    [150_000_001, 9],
    [1_400_000_000, 9],
  ])("population %i -> %i soldiers", (population, expected) => {
    expect(soldierValueFromPopulation(population)).toBe(expected);
  });

  it("rejects negative, NaN and infinite populations", () => {
    expect(() => soldierValueFromPopulation(-1)).toThrow(RangeError);
    expect(() => soldierValueFromPopulation(NaN)).toThrow(RangeError);
    expect(() => soldierValueFromPopulation(Infinity)).toThrow(RangeError);
  });
});
