import { describe, expect, it } from "vitest";
import { GameRuleError } from "@/domain/errors";
import type { Game } from "@/domain/Game";
import { RulesService, type RuleCheck, type RuleRefusalCode } from "@/domain/RulesService";
import { conquer, lap, newGame, setOwner, setSoldiers, tweak } from "./helpers/games";

// Players p0..p9 own countries c0..c9 ("Country 0" ...). p0 moves first; p3 is the human.
const rules = new RulesService();

function expectAllowed(check: RuleCheck): void {
  expect(check).toEqual({ allowed: true });
}

function expectRefused(check: RuleCheck, code: RuleRefusalCode, message: string): void {
  expect(check).toEqual({ allowed: false, code, message });
}

/** p0 holds Country 0 with 6 soldiers, ready to attack. Round 1, nothing to place. */
function readyToAttack(): Game {
  return tweak(newGame(0), (s) => setSoldiers(s, "c0", 6));
}

/** p0 owns Country 0 and Country 1 (5 soldiers each). Round 1, nothing to place. */
function twoCountries(): Game {
  return tweak(newGame(0), (s) => {
    setOwner(s, "c1", "p0");
    setSoldiers(s, "c0", 5);
    setSoldiers(s, "c1", 5);
  });
}

/** The same two countries, but in round 2 so p0 has 4 reinforcements to place. */
function twoCountriesWithAllowance(): Game {
  const game = twoCountries();
  lap(game);
  expect(game.pendingReinforcements).toBe(4);
  return game;
}

/** A game where p0 has just defeated Country 1 down to 0 and the conquest is not yet settled. */
function conquestPending(): Game {
  const game = readyToAttack();
  game.beginAttack("c0", "c1");
  game.applyBattleRound("c0", "c1", 0, 2);
  return game;
}

// ----------------------------------------------------------------------
describe("RulesService: checks every move shares (turn and game state)", () => {
  const calls: [string, (g: Game, who: string) => RuleCheck][] = [
    ["attack", (g, who) => rules.checkAttack(g, who, "c0", "c1")],
    ["transfer", (g, who) => rules.checkTransfer(g, who, "c0", "c1", 1)],
    ["reinforcement placement", (g, who) => rules.checkReinforcementPlacement(g, who, { c0: 1 })],
    ["skip turn", (g, who) => rules.checkSkipTurn(g, who)],
  ];

  it.each(calls)("%s: refused when it is not your turn", (_name, check) => {
    expectRefused(check(readyToAttack(), "p1"), "not_your_turn", "It's not your turn.");
  });

  it.each(calls)("%s: refused for someone who is not in the game", (_name, check) => {
    expectRefused(check(readyToAttack(), "ghost"), "unknown_player", "You are not a player in this game.");
  });

  it.each(calls)("%s: refused once the game is over", (_name, check) => {
    const game = tweak(newGame(0), (s) => {
      setSoldiers(s, "c0", 5);
      setSoldiers(s, "c3", 1);
    });
    conquer(game, "c0", "c3"); // the human is eliminated: game lost
    expect(game.isOver).toBe(true);
    expectRefused(check(game, "p0"), "game_over", "The game is over, so no more moves can be made.");
  });
});

// ----------------------------------------------------------------------
describe("RulesService.checkAttack", () => {
  it("allows a legal attack: your country with 2+ soldiers against someone else's", () => {
    expectAllowed(rules.checkAttack(readyToAttack(), "p0", "c0", "c1"));
  });

  it("allows an attacker with exactly 2 soldiers", () => {
    const game = tweak(newGame(0), (s) => setSoldiers(s, "c0", 2));
    expectAllowed(rules.checkAttack(game, "p0", "c0", "c5"));
  });

  it("allows continuing the same attack after a round", () => {
    const game = readyToAttack();
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 1, 0);
    expectAllowed(rules.checkAttack(game, "p0", "c0", "c1"));
  });

  it("refuses until reinforcements are fully placed", () => {
    const game = twoCountriesWithAllowance();
    expectRefused(
      rules.checkAttack(game, "p0", "c0", "c2"),
      "reinforcements_pending",
      "Place your 4 reinforcements before you attack.",
    );
    game.placeReinforcement("c0", 3);
    expectRefused(
      rules.checkAttack(game, "p0", "c0", "c2"),
      "reinforcements_pending",
      "Place your 1 reinforcement before you attack.",
    );
    game.placeReinforcement("c0", 1);
    expectAllowed(rules.checkAttack(game, "p0", "c0", "c2"));
  });

  it("refuses while a conquest is waiting to be settled", () => {
    expectRefused(
      rules.checkAttack(conquestPending(), "p0", "c0", "c2"),
      "conquest_pending",
      "Settle the conquest of Country 1 first: choose how many extra soldiers to move in.",
    );
  });

  it("refuses an unknown country", () => {
    const game = readyToAttack();
    expectRefused(rules.checkAttack(game, "p0", "zz", "c1"), "unknown_country", "That country is not in this game.");
    expectRefused(rules.checkAttack(game, "p0", "c0", "zz"), "unknown_country", "That country is not in this game.");
  });

  it("refuses attacking from a country that is not yours", () => {
    expectRefused(
      rules.checkAttack(readyToAttack(), "p0", "c2", "c1"),
      "not_your_country",
      "Country 2 is not yours, so you can't attack from it.",
    );
  });

  it("refuses attacking your own country", () => {
    expectRefused(
      rules.checkAttack(twoCountries(), "p0", "c0", "c1"),
      "own_country",
      "Country 1 is already yours, so you can't attack it.",
    );
  });

  it("refuses an attacker with fewer than 2 soldiers", () => {
    expectRefused(
      rules.checkAttack(newGame(0), "p0", "c0", "c1"),
      "too_few_soldiers",
      "Country 0 needs at least 2 soldiers to attack, and has 1.",
    );
  });

  it("refuses starting a different attack while one is in progress", () => {
    const game = twoCountries();
    game.beginAttack("c0", "c2");
    expectRefused(rules.checkAttack(game, "p0", "c0", "c4"), "attack_in_progress", "Finish your attack on Country 2 first.");
    expectRefused(rules.checkAttack(game, "p0", "c1", "c4"), "attack_in_progress", "Finish your attack on Country 2 first.");
  });

  it("refuses a second attack after the first one failed", () => {
    const game = readyToAttack();
    game.beginAttack("c0", "c1");
    game.applyBattleRound("c0", "c1", 5, 0); // attacker left on 1: attack over
    expectRefused(
      rules.checkAttack(game, "p0", "c0", "c2"),
      "already_attacked",
      "You have already attacked this turn. Only one attack is allowed per turn.",
    );
  });

  it("refuses a second attack after a stop, and after a conquest", () => {
    const stopped = readyToAttack();
    stopped.beginAttack("c0", "c1");
    stopped.stopAttack();
    expectRefused(
      rules.checkAttack(stopped, "p0", "c0", "c1"),
      "already_attacked",
      "You have already attacked this turn. Only one attack is allowed per turn.",
    );

    const conquered = readyToAttack();
    conquer(conquered, "c0", "c1", 2);
    expectRefused(
      rules.checkAttack(conquered, "p0", "c1", "c2"),
      "already_attacked",
      "You have already attacked this turn. Only one attack is allowed per turn.",
    );
  });

  it("allows an attack again on the player's next turn", () => {
    const game = readyToAttack();
    game.beginAttack("c0", "c1");
    game.stopAttack();
    lap(game);
    expect(game.currentPlayerId).toBe("p0");
    game.placeReinforcement("c0", game.pendingReinforcements);
    expectAllowed(rules.checkAttack(game, "p0", "c0", "c1"));
  });
});

// ----------------------------------------------------------------------
describe("RulesService.checkTransfer", () => {
  it("allows moving soldiers between your own countries, keeping 1 behind", () => {
    const game = twoCountries();
    expectAllowed(rules.checkTransfer(game, "p0", "c0", "c1", 1));
    expectAllowed(rules.checkTransfer(game, "p0", "c0", "c1", 4));
    expectAllowed(rules.checkTransfer(game, "p0", "c1", "c0", 4));
  });

  it("has no limit per turn", () => {
    const game = twoCountries();
    for (let i = 0; i < 4; i++) {
      expectAllowed(rules.checkTransfer(game, "p0", "c0", "c1", 1));
      game.transferSoldiers("c0", "c1", 1);
    }
    expectAllowed(rules.checkTransfer(game, "p0", "c1", "c0", 8));
  });

  it("is allowed after a failed attack, a stopped attack and a settled conquest", () => {
    const failed = twoCountries();
    failed.beginAttack("c0", "c2");
    failed.applyBattleRound("c0", "c2", 4, 0);
    expectAllowed(rules.checkTransfer(failed, "p0", "c1", "c0", 2));

    const stopped = twoCountries();
    stopped.beginAttack("c0", "c2");
    stopped.stopAttack();
    expectAllowed(rules.checkTransfer(stopped, "p0", "c0", "c1", 2));

    const conquered = twoCountries();
    conquer(conquered, "c0", "c2");
    expectAllowed(rules.checkTransfer(conquered, "p0", "c1", "c0", 2));
  });

  it("refuses until reinforcements are placed", () => {
    expectRefused(
      rules.checkTransfer(twoCountriesWithAllowance(), "p0", "c0", "c1", 1),
      "reinforcements_pending",
      "Place your 4 reinforcements before moving soldiers.",
    );
  });

  it("refuses while an attack is in progress", () => {
    const game = twoCountries();
    game.beginAttack("c0", "c2");
    expectRefused(
      rules.checkTransfer(game, "p0", "c1", "c0", 1),
      "attack_in_progress",
      "You can't move soldiers while an attack is in progress. Finish or stop the attack first.",
    );
  });

  it("refuses while a conquest is pending", () => {
    const game = twoCountries();
    game.beginAttack("c0", "c2");
    game.applyBattleRound("c0", "c2", 0, 3);
    expectRefused(
      rules.checkTransfer(game, "p0", "c1", "c0", 1),
      "conquest_pending",
      "Settle the conquest of Country 2 before moving soldiers.",
    );
  });

  it("refuses an unknown country", () => {
    expectRefused(rules.checkTransfer(twoCountries(), "p0", "zz", "c1", 1), "unknown_country", "That country is not in this game.");
    expectRefused(rules.checkTransfer(twoCountries(), "p0", "c0", "zz", 1), "unknown_country", "That country is not in this game.");
  });

  it("refuses moving out of a country that is not yours", () => {
    expectRefused(
      rules.checkTransfer(twoCountries(), "p0", "c2", "c1", 1),
      "not_your_country",
      "Country 2 is not yours, so you can't move soldiers out of it.",
    );
  });

  it("refuses moving into a country that is not yours", () => {
    expectRefused(
      rules.checkTransfer(twoCountries(), "p0", "c0", "c2", 1),
      "not_your_country",
      "Country 2 is not yours, so you can't move soldiers into it.",
    );
  });

  it("refuses the same country twice", () => {
    expectRefused(rules.checkTransfer(twoCountries(), "p0", "c0", "c0", 1), "same_country", "Pick two different countries.");
  });

  it.each([0, -1, 1.5, NaN])("refuses a bad number of soldiers (%s)", (count) => {
    expectRefused(
      rules.checkTransfer(twoCountries(), "p0", "c0", "c1", count),
      "bad_count",
      "Choose a whole number of soldiers, at least 1.",
    );
  });

  it("refuses moving so many soldiers that the source would be left empty", () => {
    expectRefused(
      rules.checkTransfer(twoCountries(), "p0", "c0", "c1", 5),
      "would_leave_empty",
      "Country 0 must keep at least 1 soldier, so you can move at most 4.",
    );
  });

  it("refuses moving out of a country that has only 1 soldier", () => {
    const game = tweak(twoCountries(), (s) => setSoldiers(s, "c0", 1));
    expectRefused(
      rules.checkTransfer(game, "p0", "c0", "c1", 1),
      "would_leave_empty",
      "Country 0 has only 1 soldier, so none can be moved out.",
    );
  });
});

// ----------------------------------------------------------------------
describe("RulesService.checkReinforcementPlacement", () => {
  it("allows placing exactly the allowance across your countries", () => {
    const game = twoCountriesWithAllowance();
    expectAllowed(rules.checkReinforcementPlacement(game, "p0", { c0: 1, c1: 3 }));
    expectAllowed(rules.checkReinforcementPlacement(game, "p0", { c0: 4 }));
    expectAllowed(rules.checkReinforcementPlacement(game, "p0", { c0: 2, c1: 2 }));
  });

  it("allows zero on a country as long as the total is right", () => {
    expectAllowed(rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", { c0: 4, c1: 0 }));
  });

  it("refuses when there is nothing to place (round 1)", () => {
    expectRefused(
      rules.checkReinforcementPlacement(newGame(0), "p0", { c0: 1 }),
      "no_reinforcements",
      "You have no reinforcements to place.",
    );
  });

  it("refuses once the allowance has been placed", () => {
    const game = twoCountriesWithAllowance();
    game.placeReinforcement("c0", 4);
    expectRefused(
      rules.checkReinforcementPlacement(game, "p0", { c0: 1 }),
      "no_reinforcements",
      "You have no reinforcements to place.",
    );
  });

  it("refuses an unknown country", () => {
    expectRefused(
      rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", { zz: 4 }),
      "unknown_country",
      "That country is not in this game.",
    );
  });

  it("refuses placing soldiers on a country that is not yours", () => {
    expectRefused(
      rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", { c0: 2, c2: 2 }),
      "not_your_country",
      "Country 2 is not yours, so you can't place soldiers there.",
    );
  });

  it("refuses a negative amount, even if the total would add up", () => {
    expectRefused(
      rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", { c0: 5, c1: -1 }),
      "negative_count",
      "You can't place a negative number of soldiers on Country 1.",
    );
  });

  it("refuses amounts that are not whole numbers", () => {
    expectRefused(
      rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", { c0: 1.5, c1: 2.5 }),
      "bad_count",
      "Soldier counts must be whole numbers.",
    );
  });

  it("refuses placing too few", () => {
    expectRefused(
      rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", { c0: 1 }),
      "wrong_total",
      "You must place exactly 4 reinforcements; you placed 1.",
    );
  });

  it("refuses placing too many", () => {
    expectRefused(
      rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", { c0: 3, c1: 2 }),
      "wrong_total",
      "You must place exactly 4 reinforcements; you placed 5.",
    );
  });

  it("refuses placing nothing", () => {
    expectRefused(
      rules.checkReinforcementPlacement(twoCountriesWithAllowance(), "p0", {}),
      "wrong_total",
      "You must place exactly 4 reinforcements; you placed 0.",
    );
  });
});

// ----------------------------------------------------------------------
describe("RulesService.checkSkipTurn", () => {
  it("allows skipping at the start of round 1 (nothing to place)", () => {
    expectAllowed(rules.checkSkipTurn(newGame(0), "p0"));
  });

  it("allows skipping once reinforcements are placed", () => {
    const game = twoCountriesWithAllowance();
    game.placeReinforcement("c0", 4);
    expectAllowed(rules.checkSkipTurn(game, "p0"));
  });

  it("allows skipping after a failed attack, a stopped attack and a settled conquest", () => {
    const failed = readyToAttack();
    failed.beginAttack("c0", "c1");
    failed.applyBattleRound("c0", "c1", 5, 0);
    expectAllowed(rules.checkSkipTurn(failed, "p0"));

    const stopped = readyToAttack();
    stopped.beginAttack("c0", "c1");
    stopped.stopAttack();
    expectAllowed(rules.checkSkipTurn(stopped, "p0"));

    const conquered = readyToAttack();
    conquer(conquered, "c0", "c1");
    expectAllowed(rules.checkSkipTurn(conquered, "p0"));
  });

  it("refuses while reinforcements are unplaced", () => {
    expectRefused(
      rules.checkSkipTurn(twoCountriesWithAllowance(), "p0"),
      "reinforcements_pending",
      "Place your 4 reinforcements before ending your turn.",
    );
  });

  it("refuses while a conquest is pending", () => {
    expectRefused(
      rules.checkSkipTurn(conquestPending(), "p0"),
      "conquest_pending",
      "Settle the conquest of Country 1 before ending your turn.",
    );
  });

  it("refuses while an attack is in progress", () => {
    const game = readyToAttack();
    game.beginAttack("c0", "c1");
    expectRefused(rules.checkSkipTurn(game, "p0"), "attack_in_progress", "Stop your attack before ending your turn.");
  });
});

// ----------------------------------------------------------------------
describe("RulesService.ensureAllowed", () => {
  it("does nothing when the move is allowed", () => {
    expect(() => rules.ensureAllowed(rules.checkSkipTurn(newGame(0), "p0"))).not.toThrow();
  });

  it("throws a GameRuleError carrying the friendly message when refused", () => {
    const refused = rules.checkSkipTurn(newGame(0), "p1");
    expect(() => rules.ensureAllowed(refused)).toThrow(GameRuleError);
    expect(() => rules.ensureAllowed(refused)).toThrow("It's not your turn.");
  });
});

describe("RulesService never changes the game", () => {
  it("leaves the game exactly as it was after any check", () => {
    const game = twoCountriesWithAllowance();
    const before = game.snapshot();
    rules.checkAttack(game, "p0", "c0", "c2");
    rules.checkTransfer(game, "p0", "c0", "c1", 1);
    rules.checkReinforcementPlacement(game, "p0", { c0: 4 });
    rules.checkSkipTurn(game, "p0");
    expect(game.snapshot()).toEqual(before);
  });
});
