import { describe, expect, it } from "vitest";
import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import { SeededRandomSource, type RandomSource } from "@/domain/random";

/** Makes a DiceRoller that produces exactly the faces listed, in order. */
function rollerShowing(faces: number[]): DiceRoller {
  let i = 0;
  const random: RandomSource = { next: () => (faces[i++] - 0.5) / 6 };
  return new DiceRoller(random);
}

describe("BattleEngine.diceCount (worked examples from the brief)", () => {
  it("attacker 10 vs defender 2 -> 2 dice each", () => {
    expect(BattleEngine.diceCount(10, 2)).toBe(2);
  });
  it("attacker 3 vs defender 5 -> 2 dice each", () => {
    expect(BattleEngine.diceCount(3, 5)).toBe(2);
  });
  it("attacker 2 vs defender 5 -> 1 die each", () => {
    expect(BattleEngine.diceCount(2, 5)).toBe(1);
  });
});

describe("BattleEngine.resolveRound", () => {
  it("rolls the right number of dice for each side", () => {
    const engine = new BattleEngine(new DiceRoller(new SeededRandomSource(5)));
    for (const [a, d, n] of [[10, 2, 2], [3, 5, 2], [2, 5, 1], [4, 4, 3]]) {
      const result = engine.resolveRound(a, d);
      expect(result.attackerDice).toHaveLength(n);
      expect(result.defenderDice).toHaveLength(n);
    }
  });

  it("full worked round: attacker 10 rolls 1,4; defender 2 rolls 2,3 -> each loses 1", () => {
    // Attacker's dice are rolled first, then the defender's.
    const engine = new BattleEngine(rollerShowing([1, 4, 2, 3]));
    const result = engine.resolveRound(10, 2);
    expect(result.attackerDice).toEqual([1, 4]);
    expect(result.defenderDice).toEqual([2, 3]);
    expect(result.pairings.map((p) => p.winner)).toEqual(["defender", "attacker"]);
    expect(result.attackerLosses).toBe(1);
    expect(result.defenderLosses).toBe(1);
    expect(10 - result.attackerLosses).toBe(9);
    expect(2 - result.defenderLosses).toBe(1);
  });

  it("rejects an attacker with fewer than 2 soldiers or an empty defender", () => {
    const engine = new BattleEngine(new DiceRoller(new SeededRandomSource(1)));
    expect(() => engine.resolveRound(1, 3)).toThrow(RangeError);
    expect(() => engine.resolveRound(3, 0)).toThrow(RangeError);
  });

  it("never takes the attacker below 1 soldier or the defender below 0", () => {
    const engine = new BattleEngine(new DiceRoller(new SeededRandomSource(2024)));
    for (let attacker = 2; attacker <= 12; attacker++) {
      for (let defender = 1; defender <= 12; defender++) {
        for (let trial = 0; trial < 50; trial++) {
          const r = engine.resolveRound(attacker, defender);
          expect(attacker - r.attackerLosses).toBeGreaterThanOrEqual(1);
          expect(defender - r.defenderLosses).toBeGreaterThanOrEqual(0);
          expect(r.attackerLosses + r.defenderLosses).toBeLessThanOrEqual(r.pairings.length);
        }
      }
    }
  });
});

describe("BattleEngine.settleDice", () => {
  it("a tie kills nobody", () => {
    const result = BattleEngine.settleDice([3], [3]);
    expect(result.pairings[0].winner).toBe("tie");
    expect(result.attackerLosses).toBe(0);
    expect(result.defenderLosses).toBe(0);
  });

  it("a tie round with two dice: one tie, one win -> only the loser of the win dies", () => {
    const result = BattleEngine.settleDice([5, 2], [5, 1]);
    expect(result.pairings.map((p) => p.winner)).toEqual(["tie", "attacker"]);
    expect(result.attackerLosses).toBe(0);
    expect(result.defenderLosses).toBe(1);
  });

  it("pairs by position and does NOT sort the dice", () => {
    // Attacker rolls 1,2 and defender rolls 6,1.
    // By position: 1 v 6 (defender wins), 2 v 1 (attacker wins) -> each side loses 1.
    // If the dice were sorted first it would be 2 v 6 and 1 v 1 (a tie) -> only the attacker loses 1.
    const result = BattleEngine.settleDice([1, 2], [6, 1]);
    expect(result.pairings.map((p) => p.winner)).toEqual(["defender", "attacker"]);
    expect(result.attackerLosses).toBe(1);
    expect(result.defenderLosses).toBe(1);
  });

  it("the higher die wins, so an equal-lower die loses", () => {
    const result = BattleEngine.settleDice([6], [5]);
    expect(result.defenderLosses).toBe(1);
    expect(result.attackerLosses).toBe(0);
  });

  it("returns copies, so callers cannot change the recorded dice", () => {
    const attacker = [4, 4];
    const result = BattleEngine.settleDice(attacker, [1, 1]);
    attacker[0] = 1;
    expect(result.attackerDice).toEqual([4, 4]);
  });

  it("rejects mismatched dice counts", () => {
    expect(() => BattleEngine.settleDice([1, 2], [3])).toThrow(RangeError);
  });
});

describe("BattleEngine.outcomeFor", () => {
  it("conquered: defender has 0 soldiers left", () => {
    expect(BattleEngine.outcomeFor(5, 0)).toBe("conquered");
  });

  it("failed: attacker is down to 1 soldier", () => {
    expect(BattleEngine.outcomeFor(1, 3)).toBe("failed");
  });

  it("continue: attacker has 2+ and defender has 1+", () => {
    expect(BattleEngine.outcomeFor(2, 1)).toBe("continue");
    expect(BattleEngine.outcomeFor(9, 4)).toBe("continue");
  });

  it("conquered takes priority if both conditions hold", () => {
    expect(BattleEngine.outcomeFor(1, 0)).toBe("conquered");
  });
});

describe("BattleEngine.runAttackStep", () => {
  it("conquered: attacker 4 beats defender 1 with a 6 against a 1", () => {
    const engine = new BattleEngine(rollerShowing([6, 1]));
    const step = engine.runAttackStep(4, 1);
    expect(step.attackerSoldiers).toBe(4);
    expect(step.defenderSoldiers).toBe(0);
    expect(step.outcome).toBe("conquered");
  });

  it("failed: attacker 2 loses its only die against defender 5 and is left on 1", () => {
    const engine = new BattleEngine(rollerShowing([1, 6]));
    const step = engine.runAttackStep(2, 5);
    expect(step.attackerSoldiers).toBe(1);
    expect(step.defenderSoldiers).toBe(5);
    expect(step.outcome).toBe("failed");
  });

  it("continue: the worked round (10 v 2) leaves 9 v 1 and the attack goes on", () => {
    const engine = new BattleEngine(rollerShowing([1, 4, 2, 3]));
    const step = engine.runAttackStep(10, 2);
    expect(step.attackerSoldiers).toBe(9);
    expect(step.defenderSoldiers).toBe(1);
    expect(step.outcome).toBe("continue");
  });

  it("a tie round changes nothing and the attack continues", () => {
    const engine = new BattleEngine(rollerShowing([3, 3]));
    const step = engine.runAttackStep(5, 4);
    expect(step.attackerSoldiers).toBe(5);
    expect(step.defenderSoldiers).toBe(4);
    expect(step.outcome).toBe("continue");
  });

  it("needs at least 2 attacking soldiers to start or continue", () => {
    const engine = new BattleEngine(new DiceRoller(new SeededRandomSource(3)));
    expect(() => engine.runAttackStep(1, 3)).toThrow(RangeError);
    expect(() => engine.runAttackStep(0, 3)).toThrow(RangeError);
  });

  it("reports the round it played, for the event log", () => {
    const engine = new BattleEngine(rollerShowing([1, 4, 2, 3]));
    const step = engine.runAttackStep(10, 2);
    expect(step.round.attackerDice).toEqual([1, 4]);
    expect(step.round.defenderDice).toEqual([2, 3]);
  });

  it("every attack ends: repeated steps always reach conquered or failed", () => {
    const engine = new BattleEngine(new DiceRoller(new SeededRandomSource(11)));
    for (let game = 0; game < 200; game++) {
      let attacker = 2 + (game % 9);
      let defender = 1 + (game % 7);
      let steps = 0;
      for (;;) {
        const step = engine.runAttackStep(attacker, defender);
        attacker = step.attackerSoldiers;
        defender = step.defenderSoldiers;
        expect(attacker).toBeGreaterThanOrEqual(1);
        expect(defender).toBeGreaterThanOrEqual(0);
        if (step.outcome !== "continue") break;
        expect(++steps).toBeLessThan(1000);
      }
      expect(attacker === 1 || defender === 0).toBe(true);
    }
  });
});
