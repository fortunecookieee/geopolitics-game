import { describe, expect, it } from "vitest";
import { DIE_SIDES } from "@/domain/DiceRoller";
import { PAIR_WIN_CHANCE, computeGameStats, luckOf, luckText, sampleTerritory } from "@/lib/gameStats";
import { smallLog } from "./helpers/statsLog";

// The statistics are a pure function of the saved events. The answers below were worked out by hand from tests/helpers/statsLog.ts.

const by = (id: string) => computeGameStats(smallLog()).players.find((p) => p.playerId === id)!;

describe("the dice chance", () => {
  it("is 15 in 36 for a fair six-sided die, from the same number of sides the dice use", () => {
    expect(DIE_SIDES).toBe(6);
    expect(PAIR_WIN_CHANCE).toBeCloseTo(15 / 36, 10);
  });
});

describe("computeGameStats on a small known game", () => {
  it("counts rounds and battle rounds", () => {
    const s = computeGameStats(smallLog());
    expect(s.rounds).toBe(3);
    expect(s.battleRounds).toBe(5);
  });

  it("counts attacks won, lost and stopped for each player", () => {
    expect(by("p0")).toMatchObject({ attacksWon: 1, attacksLost: 1, attacksStopped: 0 });
    expect(by("p1")).toMatchObject({ attacksWon: 0, attacksLost: 0, attacksStopped: 0 });
    expect(by("p2")).toMatchObject({ attacksWon: 0, attacksLost: 0, attacksStopped: 1 });
  });

  it("counts conquests per nation", () => {
    expect([by("p0").conquests, by("p1").conquests, by("p2").conquests]).toEqual([1, 0, 0]);
  });

  it("counts soldiers lost on both sides of every fight", () => {
    expect([by("p0").soldiersLost, by("p1").soldiersLost, by("p2").soldiersLost]).toEqual([4, 2, 0]);
  });

  it("counts dice pairs and wins for the attacker and for the defender, and the pairs chance predicts", () => {
    expect(by("p0")).toMatchObject({ dicePairs: 7, diceWins: 2 });
    expect(by("p0").expectedWins).toBeCloseTo((7 * 15) / 36, 10);
    expect(by("p1")).toMatchObject({ dicePairs: 4, diceWins: 1 });
    expect(by("p2")).toMatchObject({ dicePairs: 3, diceWins: 3 });
  });

  it("wins never exceed pairs, and the soldiers lost add up to the fights' losses", () => {
    const s = computeGameStats(smallLog());
    for (const p of s.players) expect(p.diceWins).toBeLessThanOrEqual(p.dicePairs);
    const lost = s.players.reduce((n, p) => n + p.soldiersLost, 0);
    expect(lost).toBe(6); // the log's fights lose 1 + 1 + 1 + 2 + 1 soldiers in total
  });

  it("tracks territory at the end of every round from the starting owners and the conquests", () => {
    const t = computeGameStats(smallLog()).territory;
    expect(t.map((x) => x.round)).toEqual([1, 2, 3]);
    expect(t[0].counts).toEqual({ p0: 1, p1: 1, p2: 1 });
    expect(t[1].counts).toEqual({ p0: 2, p1: 0, p2: 1 });
    expect(t[2].counts).toEqual({ p0: 2, p1: 0, p2: 1 });
    for (const point of t) expect(Object.values(point.counts).reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("is the same every time and does not change its input", () => {
    const log = smallLog();
    const copy = JSON.stringify(log);
    expect(computeGameStats(log)).toEqual(computeGameStats(log));
    expect(JSON.stringify(log)).toBe(copy);
  });
});

describe("edge cases", () => {
  it("an empty log gives zeros and no territory", () => {
    expect(computeGameStats([])).toEqual({ rounds: 0, battleRounds: 0, players: [], territory: [] });
  });

  it("ignores payload fields of the wrong type instead of throwing", () => {
    const log = smallLog();
    log[4] = { ...log[4], payload: { pairings: "nope", attackerLosses: "x", defenderOwnerId: 7 } };
    expect(() => computeGameStats(log)).not.toThrow();
  });

  it("works out the defender from the tracked owner when the event has no defenderOwnerId", () => {
    const log = smallLog().map((e) => {
      const { defenderOwnerId, ...rest } = e.payload;
      void defenderOwnerId;
      return { ...e, payload: rest };
    });
    expect(computeGameStats(log).players.find((p) => p.playerId === "p1")!.diceWins).toBe(1);
  });
});

describe("luck", () => {
  it("is wins minus the expected wins, written with a sign and one decimal", () => {
    expect(luckOf(by("p0"))).toBeCloseTo(2 - 105 / 36, 10);
    expect(luckText(by("p0"))).toBe("-0.9");
    expect(luckText(by("p2"))).toBe("+1.8");
    expect(luckText({ diceWins: 0, expectedWins: 0 })).toBe("0.0");
  });
});

describe("sampleTerritory", () => {
  const points = Array.from({ length: 40 }, (_, i) => ({ round: i + 1, counts: {} }));
  it("keeps everything when it already fits", () => {
    expect(sampleTerritory(points.slice(0, 5), 16)).toHaveLength(5);
  });
  it("shrinks to the maximum, keeping the first and last round in order", () => {
    const out = sampleTerritory(points, 16);
    expect(out).toHaveLength(16);
    expect(out[0].round).toBe(1);
    expect(out.at(-1)!.round).toBe(40);
    expect(out.map((p) => p.round)).toEqual([...out.map((p) => p.round)].sort((a, b) => a - b));
  });
});
