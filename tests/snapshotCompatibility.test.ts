import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Game } from "@/domain/Game";

// The save format must not change by accident. These two files were written by the code as it
// was BEFORE `Country` and `Player` became their own classes (snapshot version 1). Loading them
// and saving them again must give back exactly the same text.
function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

describe("snapshot format (version 1) stays compatible", () => {
  it.each(["snapshot-v1-mid-attack.json", "snapshot-v1-conquest-pending.json"])(
    "%s loads and saves back byte for byte",
    (file) => {
      const text = fixture(file);
      const game = Game.fromSnapshot(JSON.parse(text));
      expect(JSON.stringify(game.snapshot(), null, 2) + "\n").toBe(text);
      expect(game.snapshot().version).toBe(1);
    },
  );

  it("an old mid-attack save can carry on: the attack continues and can be conquered", () => {
    const game = Game.fromSnapshot(JSON.parse(fixture("snapshot-v1-mid-attack.json")));
    expect(game.currentPlayerId).toBe("p2");
    expect(game.round).toBe(2);
    expect(game.activeAttack).toEqual({ attackerCode: "c2", defenderCode: "c5" });
    const defender = game.getCountry("c5").soldiers;
    game.applyBattleRound("c2", "c5", 0, defender);
    expect(game.resolveConquest("c2", "c5", 1).bonusSoldiers).toBe(3); // c5 has starting value 6
    expect(game.getCountry("c5").ownerId).toBe("p2");
  });

  it("an old save with a conquest pending can be settled", () => {
    const game = Game.fromSnapshot(JSON.parse(fixture("snapshot-v1-conquest-pending.json")));
    expect(game.pendingConquest).toEqual({ attackerCode: "c0", defenderCode: "c1" });
    expect(game.getCountry("c1").soldiers).toBe(0);
    expect(game.resolveConquest("c0", "c1", 2).bonusSoldiers).toBe(2);
    expect(game.getCountry("c1").soldiers).toBe(4);
    expect(game.getCountry("c0").soldiers).toBe(4); // 6 soldiers minus the 2 moved in
  });

  it("rejects an unknown version rather than guessing", () => {
    const snap = JSON.parse(fixture("snapshot-v1-mid-attack.json"));
    snap.version = 2;
    expect(() => Game.fromSnapshot(snap)).toThrow(/unsupported version 2/);
  });
});
