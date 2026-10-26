import { Game } from "@/domain/Game";
import { ScoringNpcStrategy, type NpcStrategy } from "@/domain/NpcStrategy";
import { settingsForPlayer } from "@/domain/npcSettings";
import { MathRandomSource, type RandomSource } from "@/domain/random";
import { GameConflictError } from "@/domain/ports";
import type { EventRepository, GameRecord, GameRepository, StoredEvent } from "@/domain/ports";
import { finishGame } from "./gameResult";
import { NPC_TIME_BUDGET_MS } from "./limits";
import { NO_COMMENTARY, prepareSafely, type CommentaryHook } from "./CommentaryHook";
import { NpcTurnPlayer } from "./NpcTurnPlayer";
import { TurnMechanics } from "./TurnMechanics";

export { MAX_NPC_ROUNDS_PER_ATTACK } from "./NpcTurnPlayer";

// Plays the NPCs' turns. THE RULE: one NPC turn = one all-or-nothing save (the turn's events and the new game
// position together). Spectators see each turn land as it happens, and if the server stops half-way the game is
// still valid and `GameService.advance` simply carries on from the next NPC.
//
// It runs until it is the human's turn again, the game ends, or the time budget is used up (then it says "more").
// Two requests running it at once cannot both save the same turn: the loser's save is refused (stale revision), it
// reloads, and either stops or carries on from the new position, so no turn is ever played twice.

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
  /** Overrides the brain for EVERY NPC (tests). Normally each NPC gets the real strategy built from its saved profile. */
  strategy?: NpcStrategy;
  /** The NPCs' own dice-estimating randomness; never stored. */
  random?: RandomSource;
  mechanics?: TurnMechanics;
  /** Milliseconds; tests pass a fake clock. */
  now?: () => number;
  budgetMs?: number;
  /** Plans the AI commentary for each NPC turn. Left out: no commentary. */
  commentary?: CommentaryHook;
}

export class NpcTurnService {
  private readonly games: GameRepository;
  private readonly eventRepo: EventRepository;
  private readonly strategy: NpcStrategy | undefined;
  private readonly random: RandomSource;
  private readonly player: NpcTurnPlayer;
  private readonly now: () => number;
  private readonly budgetMs: number;
  private readonly commentary: CommentaryHook;

  constructor(deps: NpcTurnServiceDeps) {
    this.games = deps.games;
    this.eventRepo = deps.events;
    this.strategy = deps.strategy;
    this.random = deps.random ?? new MathRandomSource();
    this.player = new NpcTurnPlayer(deps.mechanics ?? new TurnMechanics());
    this.now = deps.now ?? (() => Date.now());
    this.budgetMs = deps.budgetMs ?? NPC_TIME_BUDGET_MS;
    this.commentary = deps.commentary ?? NO_COMMENTARY;
  }

  /** Plays NPC turns starting from `start` (a record that was just loaded or saved). */
  async run(start: GameRecord): Promise<NpcRunResult> {
    const startedAt = this.now();
    let record = start;
    let game = Game.fromSnapshot(record.snapshot);
    const events: StoredEvent[] = [];

    while (!game.isOver && game.currentPlayerId !== record.humanPlayerId) {
      if (this.now() - startedAt >= this.budgetMs) return { record, game, events, more: true };

      const strategy = this.strategy ?? new ScoringNpcStrategy(settingsForPlayer(record.npc, game.currentPlayerId), this.random);
      const turn = this.player.play(game, strategy);
      try {
        const ending = turn.game.isOver ? await finishGame(this.eventRepo, record, turn.game, turn.events) : undefined;
        const result = ending?.result;
        const turnEvents = ending?.events ?? turn.events;
        const commentary = prepareSafely(this.commentary, record, turn.game, turnEvents);
        const saved = await this.games.save({
          gameId: record.id,
          expectedRevision: record.revision,
          game: turn.game,
          newEvents: turnEvents,
          result,
          aiCommentaryCalls: commentary.aiCalls,
        });
        commentary.schedule(saved.events);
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
}
