import { describe, expect, it } from "vitest";
import { buildNpcSettings } from "@/domain/npcSettings";
import { ScoringNpcStrategy } from "@/domain/NpcStrategy";
import { SeededRandomSource } from "@/domain/random";
import { newGame, setOwner, setSoldiers, tweak } from "./helpers/games";

// Players p0..p9 own c0..c9; the human is p3. Soldier values are 1..9,1 (c8 has value 9, bonus 4).
const brain = (profile: Parameters<typeof buildNpcSettings>[0], difficulty: Parameters<typeof buildNpcSettings>[1] = "hard", seed = 1) =>
  new ScoringNpcStrategy(buildNpcSettings(profile, difficulty), new SeededRandomSource(seed));

/** p5 to move with 12 soldiers in c5 against a 1-soldier c0: an easy win. */
function easyWin() {
  return tweak(newGame(5), (s) => {
    setSoldiers(s, "c5", 12);
    setSoldiers(s, "c0", 1);
    s.pendingReinforcements = 0;
  });
}

describe("ScoringNpcStrategy decisions", () => {
  it("attacks when the odds are good, and says why, naming its profile", () => {
    const plan = brain("balanced").planTurn(easyWin());
    expect(plan.attack).not.toBeNull();
    expect(plan.attack!.from).toBe("c5");
    expect(plan.reason.startsWith("Balanced: ")).toBe(true);
    expect(plan.reason).toMatch(/win chance/);
    expect(plan.reason).toMatch(/\+\d+ soldiers on conquest/);
  });

  it.each(["aggressive", "defensive", "balanced"] as const)("%s names itself in the reason, with and without an attack", (profile) => {
    const label = profile.charAt(0).toUpperCase() + profile.slice(1);
    expect(brain(profile).planTurn(easyWin()).reason.startsWith(`${label}: `)).toBe(true);
    const hopeless = tweak(newGame(0), (s) => {
      for (let i = 0; i < 10; i++) setSoldiers(s, `c${i}`, 1);
      s.pendingReinforcements = 0;
    });
    const plan = brain(profile).planTurn(hopeless);
    expect(plan.attack).toBeNull();
    expect(plan.reason.startsWith(`${label}: `)).toBe(true);
  });

  it("does not attack when nobody has 2 soldiers to attack with, and holds position", () => {
    const quiet = tweak(newGame(0), (s) => {
      for (let i = 0; i < 10; i++) setSoldiers(s, `c${i}`, 1);
      s.pendingReinforcements = 0;
    });
    const plan = brain("aggressive").planTurn(quiet);
    expect(plan.attack).toBeNull();
    expect(plan.reason).toMatch(/Holding position/);
  });

  it("puts every reinforcement somewhere (nothing is left unplaced) and gives a reason", () => {
    const game = tweak(newGame(2), (s) => (s.pendingReinforcements = 2));
    for (const profile of ["aggressive", "balanced", "defensive"] as const) {
      const plan = brain(profile).planTurn(game);
      expect(plan.reinforcements.reduce((n, r) => n + r.count, 0)).toBe(2);
      expect(plan.reason.length).toBeGreaterThan(10);
    }
  });

  it("concentrates the new soldiers on the country that will attack", () => {
    const game = tweak(easyWin(), (s) => {
      s.pendingReinforcements = 2;
    });
    const plan = brain("aggressive").planTurn(game);
    expect(plan.reinforcements).toEqual([{ code: "c5", count: 2 }]);
  });

  it("a defensive profile with a threatened country sends part of the reinforcements to defend it", () => {
    const game = tweak(newGame(5), (s) => {
      setSoldiers(s, "c5", 14);
      setSoldiers(s, "c6", 1); // p5 also owns c6, which is at risk next to the big armies
      setOwner(s, "c6", "p5");
      setSoldiers(s, "c8", 14);
      s.pendingReinforcements = 6;
    });
    const plan = brain("defensive").planTurn(game);
    expect(plan.reinforcements.find((r) => r.code === "c6")?.count).toBeGreaterThan(0);
    expect(plan.reinforcements.reduce((n, r) => n + r.count, 0)).toBe(6);
  });

  it("lends soldiers from a strong safe country to the attacker, always leaving at least 1", () => {
    const game = tweak(newGame(5), (s) => {
      setOwner(s, "c6", "p5");
      setSoldiers(s, "c5", 4);
      setSoldiers(s, "c6", 15);
      setSoldiers(s, "c0", 6);
      for (const c of ["c1", "c2", "c3", "c4", "c7", "c8", "c9"]) setSoldiers(s, c, 1);
      s.pendingReinforcements = 0;
    });
    const plan = brain("aggressive").planTurn(game);
    expect(plan.transfers.length).toBeGreaterThan(0);
    for (const t of plan.transfers) {
      expect(t.count).toBeLessThanOrEqual(game.getCountry(t.from).soldiers - 1);
      expect(game.getCountry(t.from).ownerId).toBe("p5");
      expect(game.getCountry(t.to).ownerId).toBe("p5");
    }
  });

  it("the easy level never lends soldiers around (it does not use that trick)", () => {
    const game = tweak(newGame(5), (s) => {
      setOwner(s, "c6", "p5");
      setSoldiers(s, "c6", 15);
    });
    for (let seed = 1; seed < 15; seed++) expect(brain("balanced", "easy", seed).planTurn(game).transfers).toEqual([]);
  });

  it("is repeatable: the same seed gives the same plan", () => {
    expect(brain("balanced", "normal", 9).planTurn(easyWin())).toEqual(brain("balanced", "normal", 9).planTurn(easyWin()));
  });

  it("an aggressive NPC takes a risky fight that a defensive one refuses", () => {
    // 3 soldiers (after no reinforcement) against 3: roughly even odds.
    const even = tweak(newGame(5), (s) => {
      setSoldiers(s, "c5", 4);
      for (const c of ["c0", "c1", "c2", "c3", "c4", "c6", "c7", "c8", "c9"]) setSoldiers(s, c, 3);
      s.pendingReinforcements = 0;
    });
    expect(brain("aggressive").planTurn(even).attack).not.toBeNull();
    expect(brain("defensive").planTurn(even).attack).toBeNull();
  });
});

describe("ScoringNpcStrategy.reviewAttack (stop when the odds turn bad)", () => {
  function midAttack(attackers: number, defenders: number) {
    const game = tweak(newGame(5), (s) => {
      setSoldiers(s, "c5", attackers);
      setSoldiers(s, "c0", defenders);
      s.pendingReinforcements = 0;
    });
    game.beginAttack("c5", "c0");
    return game;
  }

  it("keeps fighting while the odds are good", () => {
    const review = brain("balanced").reviewAttack(midAttack(12, 3));
    expect(review.continue).toBe(true);
    expect(review.reason).toMatch(/^Balanced: /);
  });

  it("stops when the win chance falls below the profile's cutoff, and says so", () => {
    const review = brain("balanced").reviewAttack(midAttack(3, 9));
    expect(review.continue).toBe(false);
    expect(review.reason).toMatch(/^Balanced: Stopping the attack/);
    expect(review.reason).toMatch(/chance left/);
  });

  it("stops when the attacking country runs low, even if the odds are fine", () => {
    const defensive = brain("defensive").reviewAttack(midAttack(3, 1)); // minAttackerLeft is 3 for defensive
    expect(defensive.continue).toBe(false);
    expect(defensive.reason).toMatch(/down to 3 soldiers/);
    expect(brain("aggressive").reviewAttack(midAttack(3, 1)).continue).toBe(true);
  });
});
