import { describe, expect, it } from "vitest";
import {
  assignProfiles,
  buildNpcSettings,
  NPC_DIFFICULTIES,
  NPC_DIFFICULTY_NAMES,
  NPC_PROFILES,
  NPC_PROFILE_NAMES,
  settingsForPlayer,
} from "@/domain/npcSettings";
import { SeededRandomSource } from "@/domain/random";

describe("NPC settings: profiles and difficulties are named sets of numbers", () => {
  it("has the three profiles and three difficulty levels asked for", () => {
    expect([...NPC_PROFILE_NAMES].sort()).toEqual(["aggressive", "balanced", "defensive"]);
    expect([...NPC_DIFFICULTY_NAMES]).toEqual(["easy", "normal", "hard"]);
  });

  it("every profile and difficulty holds only sensible numbers", () => {
    for (const p of Object.values(NPC_PROFILES)) {
      for (const share of [p.minWinChance, p.continueCutoff, p.homeGuard, p.defendShare, p.conquestMoveShare]) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
      }
      expect(p.minAttackerLeft).toBeGreaterThanOrEqual(1);
    }
    for (const d of Object.values(NPC_DIFFICULTIES)) {
      expect(Number.isInteger(d.trials) && d.trials > 0).toBe(true);
      expect(d.estimateNoise).toBeGreaterThanOrEqual(0);
      expect(d.blunderChance).toBeGreaterThanOrEqual(0);
      expect(d.blunderChance).toBeLessThan(1);
    }
  });

  it("the profiles really differ: aggressive attacks on worse odds than balanced, balanced than defensive", () => {
    expect(NPC_PROFILES.aggressive.minWinChance).toBeLessThan(NPC_PROFILES.balanced.minWinChance);
    expect(NPC_PROFILES.balanced.minWinChance).toBeLessThan(NPC_PROFILES.defensive.minWinChance);
    expect(NPC_PROFILES.aggressive.homeGuard).toBeLessThan(NPC_PROFILES.defensive.homeGuard);
  });

  it("harder levels estimate with more trials and blunder less", () => {
    expect(NPC_DIFFICULTIES.easy.trials).toBeLessThan(NPC_DIFFICULTIES.normal.trials);
    expect(NPC_DIFFICULTIES.normal.trials).toBeLessThan(NPC_DIFFICULTIES.hard.trials);
    expect(NPC_DIFFICULTIES.easy.blunderChance).toBeGreaterThan(NPC_DIFFICULTIES.normal.blunderChance);
    expect(NPC_DIFFICULTIES.normal.blunderChance).toBeGreaterThan(NPC_DIFFICULTIES.hard.blunderChance);
  });

  it("buildNpcSettings joins a profile and a difficulty", () => {
    const s = buildNpcSettings("defensive", "hard");
    expect(s).toMatchObject({ profile: "defensive", difficulty: "hard", ...NPC_PROFILES.defensive, ...NPC_DIFFICULTIES.hard });
  });

  it("assignProfiles gives every NPC one valid profile, and the same random source gives the same answer", () => {
    const ids = ["p0", "p1", "p2", "p4", "p5", "p6", "p7", "p8", "p9"];
    const a = assignProfiles(ids, new SeededRandomSource(3));
    expect(Object.keys(a).sort()).toEqual([...ids].sort());
    for (const profile of Object.values(a)) expect(NPC_PROFILE_NAMES).toContain(profile);
    expect(assignProfiles(ids, new SeededRandomSource(3))).toEqual(a);
    const seen = new Set<string>();
    for (let seed = 1; seed < 30; seed++) Object.values(assignProfiles(ids, new SeededRandomSource(seed))).forEach((p) => seen.add(p));
    expect(seen.size).toBe(3); // all three profiles do get handed out
  });

  it("settingsForPlayer reads the saved setup, and falls back to balanced / normal for an old game", () => {
    const setup = { difficulty: "hard" as const, profiles: { p1: "aggressive" as const } };
    expect(settingsForPlayer(setup, "p1")).toMatchObject({ profile: "aggressive", difficulty: "hard" });
    expect(settingsForPlayer(setup, "p2")).toMatchObject({ profile: "balanced", difficulty: "hard" });
    expect(settingsForPlayer(undefined, "p1")).toMatchObject({ profile: "balanced", difficulty: "normal" });
    // damaged values never crash a turn
    expect(settingsForPlayer({ difficulty: "impossible", profiles: { p1: "chaotic" } } as never, "p1")).toMatchObject({ profile: "balanced", difficulty: "normal" });
  });
});
