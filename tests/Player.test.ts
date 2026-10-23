import { describe, expect, it } from "vitest";
import { GameRuleError, InvalidGameDataError } from "@/domain/errors";
import { Player } from "@/domain/Player";
import { Game } from "@/domain/Game";
import { newGame, setOwner, tweak } from "./helpers/games";

describe("Player", () => {
  it("holds who they are", () => {
    const human = Player.create({ id: "p1", name: "Ada", isHuman: true });
    const npc = Player.create({ id: "p2", name: "Bot", isHuman: false });
    expect(human.id).toBe("p1");
    expect(human.name).toBe("Ada");
    expect(human.isHuman).toBe(true);
    expect(human.isNpc).toBe(false);
    expect(npc.isHuman).toBe(false);
    expect(npc.isNpc).toBe(true);
  });

  it("starts in the game and can be eliminated, for good", () => {
    const player = Player.create({ id: "p1", name: "Ada", isHuman: true });
    expect(player.isEliminated).toBe(false);
    player.eliminate();
    expect(player.isEliminated).toBe(true);
    expect(() => player.eliminate()).toThrow(GameRuleError);
    expect(() => player.eliminate()).toThrow(/already eliminated/);
    expect(player.isEliminated).toBe(true);
  });

  it("refuses bad data with clear messages", () => {
    expect(() => Player.create({ id: "", name: "Ada", isHuman: true })).toThrow(/player.id must be a non-empty string/);
    expect(() => Player.create({ id: "p1", name: " ", isHuman: true })).toThrow(/player.name/);
    expect(() => Player.create({ id: "p1", name: "Ada", isHuman: "yes" as unknown as boolean })).toThrow(/isHuman must be true or false/);
    expect(() => Player.fromData(7, "players[2]")).toThrow(/players\[2\] must be an object/);
    expect(() => Player.fromData({ id: "p", name: "n" }, "players[2]")).toThrow(InvalidGameDataError);
  });

  it("saves only who they are, not whether they are eliminated", () => {
    const player = Player.create({ id: "p1", name: "Ada", isHuman: true });
    player.eliminate();
    expect(player.toData()).toEqual({ id: "p1", name: "Ada", isHuman: true });
    expect(Object.keys(player.toData())).toEqual(["id", "name", "isHuman"]);
  });

  it("shows a read-only copy with the country count it is given", () => {
    const player = Player.create({ id: "p1", name: "Ada", isHuman: true });
    expect(player.toView(3)).toEqual({ id: "p1", name: "Ada", isHuman: true, eliminated: false, countryCount: 3 });
    player.eliminate();
    expect(player.toView(0)).toEqual({ id: "p1", name: "Ada", isHuman: true, eliminated: true, countryCount: 0 });
    (player.toView(0) as { name: string }).name = "Hacked";
    expect(player.name).toBe("Ada");
  });

  it("does not share state with the data it was built from", () => {
    const source = { id: "p1", name: "Ada", isHuman: true };
    const player = Player.create(source);
    source.name = "Changed";
    expect(player.name).toBe("Ada");
  });
});

describe("Player elimination inside a Game", () => {
  it("a player who owns nothing is eliminated as soon as the game is loaded", () => {
    const game = tweak(newGame(0), (s) => setOwner(s, "c4", "p0"));
    expect(game.getPlayer("p4").eliminated).toBe(true);
    expect(game.getPlayer("p5").eliminated).toBe(false);
  });

  it("is marked when their last country is conquered, and they stay out", () => {
    const game = tweak(newGame(0), (s) => {
      s.countries.find((c) => c.code === "c0")!.soldiers = 6;
      s.countries.find((c) => c.code === "c8")!.soldiers = 1;
    });
    expect(game.getPlayer("p8").eliminated).toBe(false);
    game.beginAttack("c0", "c8");
    game.applyBattleRound("c0", "c8", 0, 1);
    expect(game.resolveConquest("c0", "c8").eliminatedPlayerId).toBe("p8");
    expect(game.getPlayer("p8").eliminated).toBe(true);
    expect(game.players().find((p) => p.id === "p8")!.eliminated).toBe(true);
    // and a save/load keeps them out
    expect(Game.fromSnapshot(game.snapshot()).getPlayer("p8").eliminated).toBe(true);
  });
});
