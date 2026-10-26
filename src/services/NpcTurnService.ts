import { Game } from "@/domain/Game";
import { GameRuleError } from "@/domain/errors";
import { PassiveNpcStrategy, type NpcStrategy, type NpcTurnPlan } from "@/domain/NpcStrategy";
import { GameConflictError, MAX_EVENTS_PER_SAVE } from "@/domain/ports";
import type { EventRepository, GameRecord, GameRepository, NewEvent, StoredEvent } from "@/domain/ports";
import { buildGameResult } from "./gameResult";
import { NPC_TIME_BUDGET_MS } from "./limits";
import { TurnMechanics } from "./TurnMechanics";

// Plays the NPCs' turns. THE RULE: one NPC turn = one all-or-nothing save (the turn's events and the new game
// position together). Spectators see each turn land as it happens, and if the server stops half-way the game is
// still valid and `GameService.advance` simply carries on from the next NPC.
//
// It runs until it is the human's turn again, the game ends, or the time budget is used up (then it says "more").
// Two requests running it at once cannot both save the same turn: the loser's save is refused (stale revision), it
// reloads, and either stops or carries on from the new position, so no turn is ever played twice.

/** A safety limit on one NPC attack, so a turn can never run on for ever. */
export const MAX_NPC_ROUNDS_PER_ATTACK = 60;

export interface NpcRunResult {
  record: GameRecord;
  game: Game;
  events: StoredEvent[];
  /** True when it stopped early (time) and NPC turns are still waiting. */
  more: boolean;
}

export interface NpcTurnServiceDeps {
  games: GameRepository;
  events: EventRepository;
  strategy?: NpcStrategy;
  mechanics?: TurnMechanics;
  /** Milliseconds; tests pass a fake clock. */
  now?: () => number;
  budgetMs?: number;
}

export class NpcTurnService {
  private readonly games: GameRepository;
  private readonly eventRepo: EventRepository;
  private readonly strategy: NpcStrategy;
  private readonly mechanics: TurnMechanics;
  private readonly now: () => number;
  private readonly budgetMs: number;

  constructor(deps: NpcTurnServiceDeps) {
    this.games = deps.games;
    this.eventRepo = deps.events;
    this.strategy = deps.strategy ?? new PassiveNpcStrategy();
    this.mechanics = deps.mechanics ?? new TurnMechanics();
    this.now = deps.now ?? (() => Date.now());
    this.budgetMs = deps.budgetMs ?? NPC_TIME_BUDGET_MS;
  }

  /** Plays NPC turns starting from `start` (a record that was just loaded or saved). */
  async run(start: GameRecord): Promise<NpcRunResult> {
    const startedAt = this.now();
    let record = start;
    let game = Game.fromSnapshot(record.snapshot);
    const events: StoredEvent[] = [];

    while (!game.isOver && game.currentPlayerId !== record.humanPlayerId) {
      if (this.now() - startedAt >= this.budgetMs) return { record, game, events, more: true };

      const turn = this.playOneTurn(game);
      try {
        const result = turn.game.isOver ? await buildGameResult(this.eventRepo, record, turn.game, turn.events) : undefined;
        const saved = await this.games.save({ gameId: record.id, expectedRevision: record.revision, game: turn.game, newEvents: turn.events, result });
        record = saved.record;
        game = turn.game;
        events.push(...saved.events);
      } catch (error) {
        if (!(error instanceof GameConflictError)) throw error;
        // Someone else saved first (another tab, a repeated request). Take their position and judge again.
        const latest = await this.games.find(record.id);
        if (!latest) throw error;
        record = latest;
        game = Game.fromSnapshot(record.snapshot);
        return { record, game, events, more: !game.isOver && game.currentPlayerId !== record.humanPlayerId };
      }
    }
    return { record, game, events, more: false };
  }

  /** Plays the current NPC's whole turn on a copy of the game. Nothing is saved here. */
  private playOneTurn(current: Game): { game: Game; events: NewEvent[] } {
    const game = Game.fromSnapshot(current.snapshot());
    const plan = this.strategy.planTurn(Game.fromSnapshot(game.snapshot())); // the strategy gets its own copy
    const events: NewEvent[] = [this.decisionEvent(game, plan)];
    const room = () => MAX_EVENTS_PER_SAVE - 4 - events.length; // leave space for the turn's closing events

    for (const { code, count } of plan.reinforcements) this.tryStep(() => events.push(...this.mechanics.reinforce(game, code, count)));
    for (const t of plan.transfers) this.tryStep(() => events.push(...this.mechanics.transfer(game, t.from, t.to, t.count)));

    if (plan.attack && this.tryStep(() => events.push(...this.mechanics.startAttack(game, plan.attack!.from, plan.attack!.to)))) {
      for (let rounds = 0; game.activeAttack && !game.pendingConquest && rounds < MAX_NPC_ROUNDS_PER_ATTACK && room() > 8; rounds++) {
        events.push(...this.mechanics.roll(game).events);
      }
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

  /** A step of a plan that the rules refuse is skipped (it is the strategy's mistake, not a reason to stall the game). */
  private tryStep(step: () => unknown): boolean {
    try {
      step();
      return true;
    } catch (error) {
      if (error instanceof GameRuleError) return false;
      throw error;
    }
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
