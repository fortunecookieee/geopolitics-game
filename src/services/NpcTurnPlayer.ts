import { Game } from "@/domain/Game";
import { GameRuleError } from "@/domain/errors";
import type { NpcStrategy, NpcTurnPlan } from "@/domain/NpcStrategy";
import { MAX_EVENTS_PER_SAVE } from "@/domain/ports";
import type { NewEvent } from "@/domain/ports";
import { TurnMechanics } from "./TurnMechanics";

/** A safety limit on one NPC attack, so a turn can never run on for ever. */
export const MAX_NPC_ROUNDS_PER_ATTACK = 60;

/**
 * Plays ONE NPC turn on a copy of a game, step by step through the rulebook, and describes it as events. Nothing is
 * saved here. With `strict` (used by tests), a step the rules refuse is an error instead of being skipped, which
 * proves a strategy never plans an illegal move.
 */
export class NpcTurnPlayer {
  constructor(
    private readonly mechanics: TurnMechanics,
    private readonly strict = false,
  ) {}

  /** Plays the current NPC's whole turn on a copy of the game. Nothing is saved here. */
  play(current: Game, strategy: NpcStrategy): { game: Game; events: NewEvent[] } {
    const game = Game.fromSnapshot(current.snapshot());
    const plan = strategy.planTurn(Game.fromSnapshot(game.snapshot())); // the strategy gets its own copy
    const events: NewEvent[] = [this.decisionEvent(game, plan)];
    const room = () => MAX_EVENTS_PER_SAVE - 4 - events.length; // leave space for the turn's closing events

    for (const { code, count } of plan.reinforcements) this.tryStep(() => events.push(...this.mechanics.reinforce(game, code, count)));
    for (const t of plan.transfers) this.tryStep(() => events.push(...this.mechanics.transfer(game, t.from, t.to, t.count)));

    if (plan.attack && this.tryStep(() => events.push(...this.mechanics.startAttack(game, plan.attack!.from, plan.attack!.to)))) {
      let stoppedBy: string | null = null;
      for (let rounds = 0; game.activeAttack && !game.pendingConquest && rounds < MAX_NPC_ROUNDS_PER_ATTACK && room() > 8; rounds++) {
        const review = strategy.reviewAttack?.(Game.fromSnapshot(game.snapshot()));
        if (review && !review.continue) {
          stoppedBy = review.reason;
          break;
        }
        events.push(...this.mechanics.roll(game).events);
      }
      if (stoppedBy && game.activeAttack) events.push(this.stopDecisionEvent(game, stoppedBy));
      if (game.pendingConquest) {
        const attackerCode = game.pendingConquest.attackerCode;
        const extra = Math.max(0, Math.min(plan.extraOnConquest, game.getCountry(attackerCode).soldiers - 1));
        events.push(...this.mechanics.conquer(game, extra));
      } else if (game.activeAttack) {
        events.push(...this.mechanics.stopAttack(game)); // out of rounds or room: the NPC stops
      }
    }

    if (!game.isOver) events.push(...this.mechanics.endTurn(game));
    return { game, events };
  }

  /** A step of a plan that the rules refuse is skipped (it is the strategy's mistake, not a reason to stall the game) unless `strict`. */
  private tryStep(step: () => unknown): boolean {
    try {
      step();
      return true;
    } catch (error) {
      if (!this.strict && error instanceof GameRuleError) return false;
      throw error;
    }
  }

  /** The decision to give up an attack is shown like any other decision, with its reason. */
  private stopDecisionEvent(game: Game, reason: string): NewEvent {
    const playerId = game.currentPlayerId;
    return {
      type: "npc_decision",
      round: game.round,
      actorId: playerId,
      reason: reason.trim().slice(0, 480) || "No reason was given.",
      payload: { playerId, playerName: game.getPlayer(playerId).name, reinforcements: [], transfers: [], attack: null, stopAttack: true },
    };
  }

  private decisionEvent(game: Game, plan: NpcTurnPlan): NewEvent {
    const playerId = game.currentPlayerId;
    return {
      type: "npc_decision",
      round: game.round,
      actorId: playerId,
      reason: plan.reason.trim().slice(0, 480) || "No reason was given.",
      payload: {
        playerId,
        playerName: game.getPlayer(playerId).name,
        reinforcements: plan.reinforcements,
        transfers: plan.transfers,
        attack: plan.attack,
      },
    };
  }
}
