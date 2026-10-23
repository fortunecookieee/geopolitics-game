import { describe, expect, it } from "vitest";
import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import { Game, type GameSnapshot } from "@/domain/Game";
import { GameRuleError, InvalidGameDataError } from "@/domain/errors";
import { SeededRandomSource } from "@/domain/random";

import {
  conquer,
  lap,
  newGame,
  setOwner,
  setSoldiers,
  setups,
  tweak,
  turnOrder,
} from "./helpers/games";

// --------------------------------------------------------------- tests

describe("Game setup", () => {
  it("has 10 players and 10 countries, each owner holding their own country with its soldier value", () => {
    const game = newGame();
    expect(game.players()).toHaveLength(10);
    expect(game.countries()).toHaveLength(10);
    for (let i = 0; i < 10; i++) {
      const country = game.getCountry(`c${i}`);
      expect(country.ownerId).toBe(`p${i}`);
      expect(country.soldiers).toBe((i % 9) + 1);
      expect(country.soldierValue).toBe((i % 9) + 1);
    }
  });

  it("has exactly one human and starts in round 1 with nothing to place", () => {
    const game = newGame();
    expect(game.players().filter((p) => p.isHuman).map((p) => p.id)).toEqual(["p3"]);
    expect(game.round).toBe(1);
    expect(game.status).toBe("in_progress");
    expect(game.isOver).toBe(false);
    expect(game.pendingReinforcements).toBe(0);
    expect(game.hasAttackedThisTurn).toBe(false);
    expect(game.winnerId).toBeNull();
  });

  it.each([0, 3, 7, 9])("uses the injected random source to pick seat %i as first player", (seat) => {
    const game = newGame(seat);
    expect(game.firstPlayerId).toBe(`p${seat}`);
    expect(game.currentPlayerId).toBe(`p${seat}`);
  });

  it("gives the same first player for the same seed, and varies across seeds", () => {
    const first = (seed: number) => Game.create(setups(), new SeededRandomSource(seed)).firstPlayerId;
    expect(first(5)).toBe(first(5));
    expect(new Set(Array.from({ length: 40 }, (_, seed) => first(seed))).size).toBeGreaterThan(3);
  });

  it("refuses the wrong number of players", () => {
    expect(() => Game.create(setups().slice(0, 9))).toThrow(GameRuleError);
    expect(() => Game.create([...setups(), setups()[0]])).toThrow(/exactly 10 players/);
  });

  it("refuses no human or two humans", () => {
    const none = setups().map((s) => ({ ...s, isHuman: false }));
    expect(() => Game.create(none)).toThrow(/exactly 1 human/);
    const two = setups().map((s, i) => ({ ...s, isHuman: i < 2 }));
    expect(() => Game.create(two)).toThrow(/exactly 1 human/);
  });

  it("refuses duplicate player ids, duplicate country codes and bad soldier values", () => {
    const dupPlayer = setups();
    dupPlayer[1].id = "p0";
    expect(() => Game.create(dupPlayer)).toThrow(InvalidGameDataError);

    const dupCountry = setups();
    dupCountry[1].country.code = "c0";
    expect(() => Game.create(dupCountry)).toThrow(/country codes must be unique/);

    const badValue = setups();
    badValue[1].country.soldierValue = 10;
    expect(() => Game.create(badValue)).toThrow(/soldierValue/);
  });
});

describe("Game turns and rounds", () => {
  it("goes around the table in order from the first player", () => {
    expect(turnOrder(newGame(0), 10)).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"]);
    expect(turnOrder(newGame(6), 10)).toEqual(["p6", "p7", "p8", "p9", "p0", "p1", "p2", "p3", "p4", "p5"]);
  });

  it("stays in round 1 for the whole first lap and moves to round 2 when play returns to the first player", () => {
    const game = newGame(4);
    for (let i = 0; i < 9; i++) {
      game.endTurn();
      expect(game.round).toBe(1);
    }
    game.endTurn();
    expect(game.currentPlayerId).toBe("p4");
    expect(game.round).toBe(2);
  });

  it("does not bump the round when play merely passes seat 0 (first player is p4)", () => {
    const game = newGame(4);
    turnOrder(game, 7); // now at p0
    expect(game.currentPlayerId).toBe("p0");
    expect(game.round).toBe(1);
  });

  it("skips eliminated players", () => {
    const game = tweak(newGame(0), (s) => setOwner(s, "c1", "p0")); // p1 owns nothing
    expect(game.getPlayer("p1").eliminated).toBe(true);
    expect(turnOrder(game, 4)).toEqual(["p0", "p2", "p3", "p4"]);
  });

  it("still counts rounds by seat order when the first player (p1) has been eliminated", () => {
    const game = tweak(newGame(1), (s) => {
      setOwner(s, "c1", "p0"); // first player p1 now owns nothing
      s.currentSeat = 2; // and it is p2's turn
    });
    expect(game.firstPlayerId).toBe("p1");
    expect(game.getPlayer("p1").eliminated).toBe(true);
    expect(game.round).toBe(1);
    // p2..p9, p0, then back to p2: play steps over p1's empty seat, which counts as a new round.
    for (let i = 0; i < 8; i++) {
      game.endTurn();
      expect(game.round).toBe(1);
    }
    game.endTurn();
    expect(game.currentPlayerId).toBe("p2");
    expect(game.round).toBe(2);
  });
});

describe("Game reinforcements", () => {
  it("gives nothing in round 1", () => {
    const game = newGame(0);
    for (let i = 0; i < 10; i++) {
      expect(game.pendingReinforcements).toBe(0);
      game.endTurn();
    }
  });

  it("gives 2 per country from round 2, at the start of each turn", () => {
    const game = tweak(newGame(0), (s) => {
      setOwner(s, "c8", "p0");
      setOwner(s, "c9", "p0"); // p0 now owns c0, c8, c9
    });
    lap(game); // p0's second turn begins in round 2
    expect(game.round).toBe(2);
    expect(game.currentPlayerId).toBe("p0");
    expect(game.pendingReinforcements).toBe(6);
    game.endTurn(); // p1
    expect(game.pendingReinforcements).toBe(2);
  });

  it("gives an eliminated player nothing because their turn is skipped", () => {
    const game = tweak(newGame(0), (s) => setOwner(s, "c2", "p0"));
    const seen = turnOrder(game, 12);
    expect(seen).not.toContain("p2");
  });

  it("lets the player place the allowance across their countries", () => {
    const game = tweak(newGame(0), (s) => setOwner(s, "c8", "p0"));
    lap(game);
    expect(game.pendingReinforcements).toBe(4);
    game.placeReinforcement("c0", 1);
    game.placeReinforcement("c8", 3);
    expect(game.pendingReinforcements).toBe(0);
    expect(game.getCountry("c0").soldiers).toBe(2);
    expect(game.getCountry("c8").soldiers).toBe(12);
  });

  it("refuses placing more than the allowance, on foreign countries, or bad counts", () => {
    const game = newGame(0);
    lap(game);
    expect(game.pendingReinforcements).toBe(2);
    expect(() => game.placeReinforcement("c0", 3)).toThrow(/Only 2 reinforcements left/);
    expect(() => game.placeReinforcement("c1", 1)).toThrow(/does not belong/);
    expect(() => game.placeReinforcement("c0", 0)).toThrow(GameRuleError);
    expect(() => game.placeReinforcement("c0", 1.5)).toThrow(GameRuleError);
    expect(() => game.placeReinforcement("nowhere", 1)).toThrow(/Unknown country/);
  });
});

describe("Game attack tracking", () => {
  it("allows only one attack per turn and resets at the next turn", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 5));
    expect(game.hasAttackedThisTurn).toBe(false);
    game.beginAttack("c0", "c1");
    expect(game.hasAttackedThisTurn).toBe(true);
    expect(() => game.beginAttack("c0", "c2")).toThrow(/Only one attack/);
    game.endTurn();
    expect(game.hasAttackedThisTurn).toBe(false);
  });

  it("needs 2+ attacking soldiers, an owned attacker and an enemy target", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 1));
    expect(() => game.beginAttack("c0", "c1")).toThrow(/at least 2 soldiers/);
    const strong = tweak(newGame(0), (s) => setSoldiers(s, "c0", 4));
    expect(() => strong.beginAttack("c1", "c2")).toThrow(/does not belong/);
    expect(() => strong.beginAttack("c0", "c0")).toThrow(/already belongs/);
  });

  it("applies battle losses but never leaves the attacker below 1", () => {
    const game = tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 4);
      setSoldiers(s, "c1", 5);
    });
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 1, 2);
    expect(game.getCountry("c0").soldiers).toBe(3);
    expect(game.getCountry("c1").soldiers).toBe(3);
    expect(() => game.applyBattleRound("c0", "c1", 3, 0)).toThrow(/must keep at least 1/);
    expect(() => game.applyBattleRound("c0", "c1", 0, 4)).toThrow(/only has 3/);
  });

  it("refuses battle rounds before an attack has begun", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 4));
    expect(() => game.applyBattleRound("c0", "c1", 0, 1)).toThrow(/No attack is in progress/);
  });

  it("cannot end the turn while a defeated country awaits conquest", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 4));
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 0, 2);
    expect(game.getCountry("c1").soldiers).toBe(0);
    expect(() => game.endTurn()).toThrow(/must be conquered/);
  });
});

describe("Game conquest (assumption A2: automatic bonus, optional extra transfer)", () => {
  // p0 attacks from c0 (6 soldiers) into c8 ("India", value 9, bonus 4) which has 1 soldier.
  function indiaScenario(): Game {
    return tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 6);
      setSoldiers(s, "c8", 1);
    });
  }

  it("moves ownership to the attacker and puts the bonus in the conquered country automatically", () => {
    const game = indiaScenario();
    const result = conquer(game, "c0", "c8");
    expect(result.bonusSoldiers).toBe(4);
    expect(result.extraMoved).toBe(0);
    expect(game.getCountry("c8").ownerId).toBe("p0");
    expect(game.getCountry("c8").soldiers).toBe(4);
    expect(game.getCountry("c0").soldiers).toBe(6);
  });

  it("uses the starting soldier value, not the current soldiers: Vatican-like (1) gives 2", () => {
    const game = tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 3);
      setSoldiers(s, "c9", 6); // reinforced far above its starting value of 1
    });
    const result = conquer(game, "c0", "c9");
    expect(result.bonusSoldiers).toBe(2);
    expect(game.getCountry("c9").soldiers).toBe(2);
  });

  it("lets the player move extra soldiers in; the attacker keeps at least 1", () => {
    const game = indiaScenario();
    const result = conquer(game, "c0", "c8", 3);
    expect(result.extraMoved).toBe(3);
    expect(game.getCountry("c8").soldiers).toBe(4 + 3);
    expect(game.getCountry("c0").soldiers).toBe(3);
  });

  it("allows moving everything but the last soldier", () => {
    const game = indiaScenario();
    conquer(game, "c0", "c8", 5);
    expect(game.getCountry("c0").soldiers).toBe(1);
    expect(game.getCountry("c8").soldiers).toBe(9);
  });

  it("refuses an over-large transfer and leaves the country still awaiting conquest", () => {
    const game = indiaScenario();
    game.beginAttack("c0", "c8");
    game.applyBattleRound("c0", "c8", 0, 1);
    expect(() => game.resolveConquest("c0", "c8", 6)).toThrow(/must keep at least 1/);
    expect(game.getCountry("c8").ownerId).toBe("p8");
    expect(game.getCountry("c8").soldiers).toBe(0);
    expect(() => game.resolveConquest("c0", "c8", -1)).toThrow(GameRuleError);
    expect(() => game.resolveConquest("c0", "c8", 1.5)).toThrow(GameRuleError);
    expect(game.resolveConquest("c0", "c8", 5).extraMoved).toBe(5); // the largest legal transfer still works
  });

  it("always leaves the conquered country with at least the bonus", () => {
    for (let extra = 0; extra <= 5; extra++) {
      const game = indiaScenario();
      conquer(game, "c0", "c8", extra);
      expect(game.getCountry("c8").soldiers).toBeGreaterThanOrEqual(4);
    }
  });

  it("refuses to conquer a country that still has soldiers, or before any attack", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 6));
    expect(() => game.resolveConquest("c0", "c1")).toThrow(/No attack is in progress/);
    game.beginAttack("c0", "c1");
    expect(() => game.resolveConquest("c0", "c1")).toThrow(/not conquered/);
  });

  it("the conquered country cannot attack this turn, but can on the player's next turn", () => {
    const game = indiaScenario();
    conquer(game, "c0", "c8", 4); // c8 now has 8
    expect(() => game.beginAttack("c8", "c1")).toThrow(/Only one attack/);
    lap(game); // back to p0
    expect(game.currentPlayerId).toBe("p0");
    expect(() => game.beginAttack("c8", "c1")).not.toThrow();
  });

  it("reports an eliminated player when their last country falls", () => {
    const game = indiaScenario();
    const result = conquer(game, "c0", "c8");
    expect(result.eliminatedPlayerId).toBe("p8");
    expect(game.getPlayer("p8").eliminated).toBe(true);
    expect(game.getPlayer("p0").countryCount).toBe(2);
  });

  it("does not report elimination when the loser still has other countries", () => {
    const game = tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 6);
      setSoldiers(s, "c8", 1);
      setOwner(s, "c9", "p8");
    });
    const result = conquer(game, "c0", "c8");
    expect(result.eliminatedPlayerId).toBeNull();
    expect(game.getPlayer("p8").eliminated).toBe(false);
  });
});

describe("Game winning and losing", () => {
  it("is a win when the human owns all 10 countries", () => {
    const game = tweak(newGame(3), (s) => {
      for (let i = 0; i < 9; i++) if (i !== 3) setOwner(s, `c${i}`, "p3");
      setOwner(s, "c3", "p3");
      setSoldiers(s, "c3", 5);
      setSoldiers(s, "c9", 1);
    });
    const result = conquer(game, "c3", "c9");
    expect(result.status).toBe("won");
    expect(game.status).toBe("won");
    expect(game.winnerId).toBe("p3");
    expect(game.isOver).toBe(true);
  });

  it("is a loss when the human is eliminated (A3), even though NPCs still hold countries", () => {
    const game = tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 5);
      setSoldiers(s, "c3", 1);
    });
    const result = conquer(game, "c0", "c3");
    expect(result.eliminatedPlayerId).toBe("p3");
    expect(result.status).toBe("lost");
    expect(game.status).toBe("lost");
    expect(game.winnerId).toBeNull();
  });

  it("allows no more moves once the game is over", () => {
    const game = tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 5);
      setSoldiers(s, "c3", 1);
    });
    conquer(game, "c0", "c3");
    expect(() => game.endTurn()).toThrow(/game is over/);
    expect(() => game.beginAttack("c0", "c1")).toThrow(/game is over/);
    expect(() => game.transferSoldiers("c0", "c3", 1)).toThrow(/game is over/);
    expect(() => game.placeReinforcement("c0", 1)).toThrow(/game is over/);
  });
});

describe("Game transfers", () => {
  it("moves soldiers between the current player's own countries", () => {
    const game = tweak(newGame(0), (s) => {
      setOwner(s, "c1", "p0");
      setSoldiers(s, "c0", 5);
    });
    game.transferSoldiers("c0", "c1", 3);
    expect(game.getCountry("c0").soldiers).toBe(2);
    expect(game.getCountry("c1").soldiers).toBe(5);
  });

  it("always leaves at least 1 soldier behind", () => {
    const game = tweak(newGame(0), (s) => {
      setOwner(s, "c1", "p0");
      setSoldiers(s, "c0", 5);
    });
    expect(() => game.transferSoldiers("c0", "c1", 5)).toThrow(/must keep at least 1/);
    game.transferSoldiers("c0", "c1", 4);
    expect(game.getCountry("c0").soldiers).toBe(1);
  });

  it("refuses foreign countries, the same country and bad counts", () => {
    const game = tweak(newGame(0), (s) => setOwner(s, "c1", "p0"));
    expect(() => game.transferSoldiers("c0", "c2", 1)).toThrow(/does not belong/);
    expect(() => game.transferSoldiers("c2", "c0", 1)).toThrow(/does not belong/);
    expect(() => game.transferSoldiers("c0", "c0", 1)).toThrow(/same country/);
    expect(() => game.transferSoldiers("c1", "c0", 0)).toThrow(GameRuleError);
    expect(() => game.transferSoldiers("c1", "c0", -2)).toThrow(GameRuleError);
  });
});

describe("Game encapsulation", () => {
  it("hands out copies, so editing them does not change the game", () => {
    const game = newGame();
    (game.countries()[0] as { soldiers: number }).soldiers = 999;
    expect(game.getCountry("c0").soldiers).toBe(1);

    (game.getCountry("c1") as { soldiers: number }).soldiers = 999;
    expect(game.getCountry("c1").soldiers).toBe(2);

    (game.players()[0] as { isHuman: boolean }).isHuman = true;
    expect(game.getPlayer("p0").isHuman).toBe(false);

    const snap = game.snapshot();
    snap.countries[0].soldiers = 999;
    snap.players[0].name = "Hacked";
    expect(game.getCountry("c0").soldiers).toBe(1);
    expect(game.getPlayer("p0").name).toBe("Player 0");
  });

  it("is not changed by editing the data it was built from", () => {
    const snap = newGame().snapshot();
    const game = Game.fromSnapshot(snap);
    snap.countries[0].soldiers = 999;
    expect(game.getCountry("c0").soldiers).toBe(1);
  });
});

describe("Game save and load", () => {
  function playSome(game: Game) {
    game.endTurn();
    game.endTurn();
    game.endTurn();
  }

  it("rebuilds an identical game from its snapshot", () => {
    const game = newGame(2);
    playSome(game);
    expect(Game.fromSnapshot(game.snapshot()).snapshot()).toEqual(game.snapshot());
  });

  it("survives a JSON round trip, as Firestore storage will do", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 6));
    conquer(game, "c0", "c1", 2);
    const copy = Game.fromSnapshot(JSON.parse(JSON.stringify(game.snapshot())));
    expect(copy.snapshot()).toEqual(game.snapshot());
    expect(copy.hasAttackedThisTurn).toBe(true);
    expect(copy.getCountry("c1").ownerId).toBe("p0");
  });

  it("can be saved while a defeated country awaits conquest, then finish the conquest after reload", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 6));
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 0, 2);
    const reloaded = Game.fromSnapshot(JSON.parse(JSON.stringify(game.snapshot())));
    expect(reloaded.resolveConquest("c0", "c1", 1).bonusSoldiers).toBe(2);
  });

  it("behaves the same after a reload as the original would have", () => {
    const original = newGame(1);
    const reloaded = Game.fromSnapshot(original.snapshot());
    for (const g of [original, reloaded]) turnOrder(g, 13);
    expect(reloaded.snapshot()).toEqual(original.snapshot());
  });

  it("rejects corrupt or inconsistent data with a clear message", () => {
    const good = (): GameSnapshot => newGame().snapshot();
    const cases: [string, (s: GameSnapshot) => void, RegExp][] = [
      ["wrong version", (s) => (s.version = 99), /unsupported version/],
      ["unknown owner", (s) => (s.countries[0].ownerId = "ghost"), /unknown player/],
      ["missing countries", (s) => s.countries.pop(), /countries must be a list of 10/],
      ["round 0", (s) => (s.round = 0), /round must be/],
      ["seat out of range", (s) => (s.currentSeat = 10), /currentSeat/],
      ["fractional soldiers", (s) => (s.countries[0].soldiers = 1.5), /soldiers must be a whole number/],
      ["negative soldiers", (s) => (s.countries[0].soldiers = -1), /soldiers must be a whole number/],
      ["0 soldiers with no attack", (s) => (s.countries[1].soldiers = 0), /no attack is in progress/],
      ["status that does not match", (s) => (s.status = "won"), /does not match the countries/],
      ["bad status word", (s) => ((s as { status: string }).status = "paused"), /status is not recognised/],
      ["winner that does not match", (s) => (s.winnerId = "p0"), /winnerId does not match/],
      ["two humans", (s) => (s.players[0].isHuman = true), /exactly 1 human/],
      ["duplicate player ids", (s) => (s.players[1].id = "p0"), /ids must be unique/],
      ["current player eliminated", (s) => setOwner(s, "c0", "p1"), /current player has no countries/],
    ];
    for (const [label, edit, message] of cases) {
      const snap = good();
      edit(snap);
      expect(() => Game.fromSnapshot(snap), label).toThrow(message);
      expect(() => Game.fromSnapshot(snap), label).toThrow(InvalidGameDataError);
    }
    for (const junk of [null, undefined, 42, "game", [], {}]) {
      expect(() => Game.fromSnapshot(junk)).toThrow(InvalidGameDataError);
    }
  });
});

describe("Game attack in progress", () => {
  function ready(): Game {
    return tweak(newGame(0), (s) => setSoldiers(s, "c0", 6));
  }

  it("knows which attack is in progress, and returns a copy", () => {
    const game = ready();
    expect(game.activeAttack).toBeNull();
    game.beginAttack("c0", "c1");
    expect(game.activeAttack).toEqual({ attackerCode: "c0", defenderCode: "c1" });
    const copy = game.activeAttack!;
    copy.defenderCode = "c9";
    expect(game.activeAttack).toEqual({ attackerCode: "c0", defenderCode: "c1" });
  });

  it("refuses battle rounds for a different pair than the attack in progress", () => {
    const game = ready();
    game.beginAttack("c0", "c1");
    expect(() => game.applyBattleRound("c0", "c2", 0, 1)).toThrow(/not the attack in progress/);
  });

  it("clears the attack, with no conquest pending, when the attacker is left on 1 (failed)", () => {
    const game = ready();
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 5, 0);
    expect(game.getCountry("c0").soldiers).toBe(1);
    expect(game.activeAttack).toBeNull();
    expect(game.pendingConquest).toBeNull();
    expect(game.hasAttackedThisTurn).toBe(true);
    expect(() => game.applyBattleRound("c0", "c1", 0, 0)).toThrow(/No attack is in progress/);
  });

  it("keeps the attack going after a tie round", () => {
    const game = ready();
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 0, 0);
    expect(game.activeAttack).not.toBeNull();
    expect(game.pendingConquest).toBeNull();
  });

  it("reports a pending conquest when the defender hits 0, and clears everything once settled", () => {
    const game = ready();
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 0, 2);
    expect(game.pendingConquest).toEqual({ attackerCode: "c0", defenderCode: "c1" });
    game.resolveConquest("c0", "c1");
    expect(game.pendingConquest).toBeNull();
    expect(game.activeAttack).toBeNull();
  });

  it("can stop an attack, but not while a conquest is pending or when none is running", () => {
    const game = ready();
    expect(() => game.stopAttack()).toThrow(/No attack is in progress/);
    game.beginAttack("c0", "c1");
    game.stopAttack();
    expect(game.activeAttack).toBeNull();
    expect(game.hasAttackedThisTurn).toBe(true);

    const pending = ready();
    pending.beginAttack("c0", "c1");
    pending.applyBattleRound("c0", "c1", 0, 2);
    expect(() => pending.stopAttack()).toThrow(/must be conquered first/);
  });

  it("clears the attack when the turn ends", () => {
    const game = ready();
    game.beginAttack("c0", "c1");
    game.endTurn();
    expect(game.activeAttack).toBeNull();
  });

  it("refuses transfers while an attack is in progress, and allows them again once it ends", () => {
    const game = tweak(newGame(0), (s) => {
      setOwner(s, "c9", "p0");
      setSoldiers(s, "c0", 6);
    });
    game.beginAttack("c0", "c1");
    expect(() => game.transferSoldiers("c0", "c9", 1)).toThrow(/attack is in progress/);
    game.stopAttack();
    game.transferSoldiers("c0", "c9", 1);
    expect(game.getCountry("c9").soldiers).toBe(2);
  });

  it("is saved and restored with the attack in progress", () => {
    const game = ready();
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 1, 0);
    const reloaded = Game.fromSnapshot(JSON.parse(JSON.stringify(game.snapshot())));
    expect(reloaded.activeAttack).toEqual({ attackerCode: "c0", defenderCode: "c1" });
    expect(reloaded.snapshot()).toEqual(game.snapshot());
  });

  it("rejects saved attacks that make no sense", () => {
    const base = (): GameSnapshot => {
      const g = ready();
      g.beginAttack("c0", "c1");
      return g.snapshot();
    };
    const cases: [string, (s: GameSnapshot) => void, RegExp][] = [
      ["unknown country", (s) => (s.activeAttack!.defenderCode = "zz"), /unknown country/],
      ["not flagged as attacked", (s) => (s.hasAttackedThisTurn = false), /none was started/],
      ["attacker not the current player's", (s) => (s.activeAttack!.attackerCode = "c2"), /does not belong to the current player/],
      ["defender is the current player's", (s) => (s.activeAttack!.defenderCode = "c0"), /belongs to the current player/],
      ["junk", (s) => ((s as { activeAttack: unknown }).activeAttack = "attack"), /must be null or an attack/],
    ];
    for (const [label, edit, message] of cases) {
      const snap = base();
      edit(snap);
      expect(() => Game.fromSnapshot(snap), label).toThrow(message);
    }
  });
});

describe("Game records the winner, human or NPC", () => {
  it("records an NPC as the winner when it takes the last country, which is the human's", () => {
    const game = tweak(newGame(0), (s) => {
      for (let i = 1; i <= 9; i++) if (i !== 3) setOwner(s, `c${i}`, "p0"); // p0 owns all but the human's c3
      setSoldiers(s, "c0", 5);
      setSoldiers(s, "c3", 1);
    });
    const result = conquer(game, "c0", "c3");
    expect(result.eliminatedPlayerId).toBe("p3");
    expect(game.status).toBe("lost");
    expect(game.winnerId).toBe("p0");
    expect(game.getPlayer(game.winnerId!).isHuman).toBe(false);
    expect(game.isOver).toBe(true);
  });

  it("records the human as the winner when the human takes the last country", () => {
    const game = tweak(newGame(3), (s) => {
      for (let i = 0; i < 9; i++) setOwner(s, `c${i}`, "p3");
      setSoldiers(s, "c3", 5);
      setSoldiers(s, "c9", 1);
    });
    conquer(game, "c3", "c9");
    expect(game.winnerId).toBe("p3");
    expect(game.getPlayer(game.winnerId!).isHuman).toBe(true);
  });

  it("records no winner when the human is eliminated while several NPCs remain (A3)", () => {
    const game = tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 5);
      setSoldiers(s, "c3", 1);
    });
    conquer(game, "c0", "c3");
    expect(game.status).toBe("lost");
    expect(game.winnerId).toBeNull();
  });

  it("survives save and load after the game is over", () => {
    const game = tweak(newGame(0), (s) => {
      for (let i = 1; i <= 9; i++) if (i !== 3) setOwner(s, `c${i}`, "p0");
      setSoldiers(s, "c0", 5);
      setSoldiers(s, "c3", 1);
    });
    conquer(game, "c0", "c3");
    const reloaded = Game.fromSnapshot(JSON.parse(JSON.stringify(game.snapshot())));
    expect(reloaded.winnerId).toBe("p0");
    expect(reloaded.status).toBe("lost");
  });
});

describe("Game invariants under random play", () => {
  it("never breaks the rules or loses soldiers it cannot account for", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = new SeededRandomSource(seed);
      const pick = (n: number) => Math.floor(random.next() * n);
      const engine = new BattleEngine(new DiceRoller(new SeededRandomSource(seed * 7919)));
      const game = Game.create(setups(), random);

      let expectedTotal = game.countries().reduce((sum, c) => sum + c.soldiers, 0);

      for (let turn = 0; turn < 600 && !game.isOver; turn++) {
        const me = game.currentPlayerId;

        // Place the allowance anywhere among our countries.
        while (game.pendingReinforcements > 0) {
          const mine = game.countriesOwnedBy(me);
          const amount = 1 + pick(game.pendingReinforcements);
          game.placeReinforcement(mine[pick(mine.length)].code, amount);
          expectedTotal += amount;
        }

        // Sometimes shuffle soldiers between our own countries.
        const mine = game.countriesOwnedBy(me);
        if (mine.length >= 2 && random.next() < 0.5) {
          const [from, to] = [mine[pick(mine.length)], mine[pick(mine.length)]];
          const movable = from.soldiers - 1;
          if (from.code !== to.code && movable >= 1) game.transferSoldiers(from.code, to.code, 1 + pick(movable));
        }

        // Usually attack: strongest country against a random enemy, until conquered, failed or a coin flip says stop.
        const attackers = game.countriesOwnedBy(me).filter((c) => c.soldiers >= 2);
        const enemies = game.countries().filter((c) => c.ownerId !== me);
        if (attackers.length > 0 && enemies.length > 0 && random.next() < 0.9) {
          const attacker = attackers.reduce((a, b) => (b.soldiers > a.soldiers ? b : a));
          const defender = enemies[pick(enemies.length)];
          game.beginAttack(attacker.code, defender.code);
          for (;;) {
            const a = game.getCountry(attacker.code).soldiers;
            const d = game.getCountry(defender.code).soldiers;
            const step = engine.runAttackStep(a, d);
            game.applyBattleRound(attacker.code, defender.code, step.round.attackerLosses, step.round.defenderLosses);
            expectedTotal -= step.round.attackerLosses + step.round.defenderLosses;
            if (step.outcome === "conquered") {
              const extra = pick(game.getCountry(attacker.code).soldiers); // 0 .. soldiers-1
              const result = game.resolveConquest(attacker.code, defender.code, extra);
              expectedTotal += result.bonusSoldiers;
              break;
            }
            if (step.outcome === "failed" || random.next() < 0.15) break;
          }
        }

        // Invariants at every stable point.
        const countries = game.countries();
        expect(countries).toHaveLength(10);
        for (const c of countries) {
          expect(c.soldiers).toBeGreaterThanOrEqual(1);
          expect(game.players().some((p) => p.id === c.ownerId)).toBe(true);
        }
        expect(countries.reduce((sum, c) => sum + c.soldiers, 0)).toBe(expectedTotal);
        expect(game.players().reduce((sum, p) => sum + p.countryCount, 0)).toBe(10);
        expect(Game.fromSnapshot(game.snapshot()).snapshot()).toEqual(game.snapshot());

        if (!game.isOver) game.endTurn();
      }
    }
  });
});
