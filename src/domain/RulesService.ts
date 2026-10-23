import type { CountryView, Game } from "./Game";
import { GameRuleError } from "./errors";

export type RuleRefusalCode =
  | "game_over"
  | "unknown_player"
  | "not_your_turn"
  | "reinforcements_pending"
  | "conquest_pending"
  | "attack_in_progress"
  | "already_attacked"
  | "unknown_country"
  | "not_your_country"
  | "own_country"
  | "too_few_soldiers"
  | "same_country"
  | "bad_count"
  | "would_leave_empty"
  | "no_reinforcements"
  | "negative_count"
  | "wrong_total";

export type RuleCheck =
  | { allowed: true }
  | { allowed: false; code: RuleRefusalCode; message: string };

const ALLOWED: RuleCheck = { allowed: true };

function refuse(code: RuleRefusalCode, message: string): RuleCheck {
  return { allowed: false, code, message };
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * The player-facing rulebook. Each `check...` method answers "may this player do this
 * right now?" and, if not, gives a short, friendly reason that can be shown on screen.
 * It never changes the game; `Game` still protects its own state when a move is applied.
 */
export class RulesService {
  /** A legal attack: starting one, or continuing the attack already in progress. */
  checkAttack(game: Game, playerId: string, attackerCode: string, targetCode: string): RuleCheck {
    const turn = this.checkTurn(game, playerId);
    if (!turn.allowed) return turn;
    const unplaced = this.reinforcementsUnplaced(game, "before you attack");
    if (unplaced) return unplaced;
    const conquest = this.conquestUnsettled(game, "first: choose how many extra soldiers to move in");
    if (conquest) return conquest;

    const attacker = this.findCountry(game, attackerCode);
    const target = this.findCountry(game, targetCode);
    if (!attacker || !target) return refuse("unknown_country", "That country is not in this game.");
    if (attacker.ownerId !== playerId) {
      return refuse("not_your_country", `${attacker.name} is not yours, so you can't attack from it.`);
    }
    if (target.ownerId === playerId) {
      return refuse("own_country", `${target.name} is already yours, so you can't attack it.`);
    }

    const active = game.activeAttack;
    if (active) {
      if (active.attackerCode === attackerCode && active.defenderCode === targetCode) {
        // Continuing the same attack is allowed as long as the attacker can still roll.
      } else {
        const defending = this.findCountry(game, active.defenderCode);
        return refuse("attack_in_progress", `Finish your attack on ${defending?.name ?? "that country"} first.`);
      }
    } else if (game.hasAttackedThisTurn) {
      return refuse("already_attacked", "You have already attacked this turn. Only one attack is allowed per turn.");
    }

    if (attacker.soldiers < 2) {
      return refuse(
        "too_few_soldiers",
        `${attacker.name} needs at least 2 soldiers to attack, and has ${attacker.soldiers}.`,
      );
    }
    return ALLOWED;
  }

  /** A legal transfer between two of the player's own countries. */
  checkTransfer(game: Game, playerId: string, fromCode: string, toCode: string, count: number): RuleCheck {
    const turn = this.checkTurn(game, playerId);
    if (!turn.allowed) return turn;
    const unplaced = this.reinforcementsUnplaced(game, "before moving soldiers");
    if (unplaced) return unplaced;
    const conquest = this.conquestUnsettled(game, "before moving soldiers");
    if (conquest) return conquest;
    if (game.activeAttack) {
      return refuse(
        "attack_in_progress",
        "You can't move soldiers while an attack is in progress. Finish or stop the attack first.",
      );
    }

    const from = this.findCountry(game, fromCode);
    const to = this.findCountry(game, toCode);
    if (!from || !to) return refuse("unknown_country", "That country is not in this game.");
    if (from.ownerId !== playerId) {
      return refuse("not_your_country", `${from.name} is not yours, so you can't move soldiers out of it.`);
    }
    if (to.ownerId !== playerId) {
      return refuse("not_your_country", `${to.name} is not yours, so you can't move soldiers into it.`);
    }
    if (from.code === to.code) return refuse("same_country", "Pick two different countries.");
    if (!Number.isInteger(count) || count < 1) {
      return refuse("bad_count", "Choose a whole number of soldiers, at least 1.");
    }
    const movable = from.soldiers - 1;
    if (count > movable) {
      return refuse(
        "would_leave_empty",
        movable === 0
          ? `${from.name} has only 1 soldier, so none can be moved out.`
          : `${from.name} must keep at least 1 soldier, so you can move at most ${movable}.`,
      );
    }
    return ALLOWED;
  }

  /**
   * A legal way to place the whole reinforcement allowance: `placements` maps a country code
   * to the number of soldiers to add. The total must equal the allowance exactly.
   */
  checkReinforcementPlacement(
    game: Game,
    playerId: string,
    placements: Readonly<Record<string, number>>,
  ): RuleCheck {
    const turn = this.checkTurn(game, playerId);
    if (!turn.allowed) return turn;
    const allowance = game.pendingReinforcements;
    if (allowance === 0) return refuse("no_reinforcements", "You have no reinforcements to place.");

    let total = 0;
    for (const [code, count] of Object.entries(placements)) {
      const country = this.findCountry(game, code);
      if (!country) return refuse("unknown_country", "That country is not in this game.");
      if (country.ownerId !== playerId) {
        return refuse("not_your_country", `${country.name} is not yours, so you can't place soldiers there.`);
      }
      if (!Number.isInteger(count)) return refuse("bad_count", "Soldier counts must be whole numbers.");
      if (count < 0) {
        return refuse("negative_count", `You can't place a negative number of soldiers on ${country.name}.`);
      }
      total += count;
    }
    if (total !== allowance) {
      return refuse(
        "wrong_total",
        `You must place exactly ${plural(allowance, "reinforcement")}; you placed ${total}.`,
      );
    }
    return ALLOWED;
  }

  /** Skipping (ending) the turn. */
  checkSkipTurn(game: Game, playerId: string): RuleCheck {
    const turn = this.checkTurn(game, playerId);
    if (!turn.allowed) return turn;
    const unplaced = this.reinforcementsUnplaced(game, "before ending your turn");
    if (unplaced) return unplaced;
    const conquest = this.conquestUnsettled(game, "before ending your turn");
    if (conquest) return conquest;
    if (game.activeAttack) {
      return refuse("attack_in_progress", "Stop your attack before ending your turn.");
    }
    return ALLOWED;
  }

  /** For services: throws a `GameRuleError` carrying the friendly message if the move was refused. */
  ensureAllowed(check: RuleCheck): void {
    if (!check.allowed) throw new GameRuleError(check.message);
  }

  // -------------------------------------------------------------- helpers

  private checkTurn(game: Game, playerId: string): RuleCheck {
    if (game.isOver) return refuse("game_over", "The game is over, so no more moves can be made.");
    if (!game.players().some((p) => p.id === playerId)) {
      return refuse("unknown_player", "You are not a player in this game.");
    }
    if (game.currentPlayerId !== playerId) return refuse("not_your_turn", "It's not your turn.");
    return ALLOWED;
  }

  private reinforcementsUnplaced(game: Game, when: string): RuleCheck | null {
    const left = game.pendingReinforcements;
    if (left === 0) return null;
    return refuse("reinforcements_pending", `Place your ${plural(left, "reinforcement")} ${when}.`);
  }

  private conquestUnsettled(game: Game, when: string): RuleCheck | null {
    const pending = game.pendingConquest;
    if (!pending) return null;
    const country = this.findCountry(game, pending.defenderCode);
    return refuse("conquest_pending", `Settle the conquest of ${country?.name ?? "the defeated country"} ${when}.`);
  }

  private findCountry(game: Game, code: string): CountryView | undefined {
    return game.countries().find((c) => c.code === code);
  }
}
