import type { Game } from "@/domain/Game";
import { CommentaryPlanner } from "@/domain/commentary";
import type { GameRecord, NewEvent, StoredEvent } from "@/domain/ports";
import type { CommentaryJob } from "./CommentaryService";

// The link between a move and its commentary. Before the save it plans the lines and says how many Gemini calls the
// move uses (saved on the game in the same transaction). After the save it hands the lines, now numbered, to whoever
// runs them in the background. It does no I/O itself.

export interface PreparedCommentary {
  /** Added to the game's `aiCommentaryCalls` by the same save. */
  aiCalls: number;
  /** Call once the save has succeeded, with the events it wrote. */
  schedule(saved: readonly StoredEvent[]): void;
}

export interface CommentaryHook {
  prepare(record: GameRecord, game: Game, events: readonly NewEvent[]): PreparedCommentary;
}

/** The do-nothing hook: no commentary is planned. */
export const NO_COMMENTARY: CommentaryHook = {
  prepare: () => ({ aiCalls: 0, schedule: () => {} }),
};

export class PlanningCommentaryHook implements CommentaryHook {
  private readonly planner = new CommentaryPlanner();

  constructor(
    /** Runs the jobs in the background (in production: after the response has been sent). Must not throw. */
    private readonly start: (gameId: string, jobs: CommentaryJob[], ownerUid: string) => void,
    private readonly aiEnabled: boolean,
  ) {}

  prepare(record: GameRecord, game: Game, events: readonly NewEvent[]): PreparedCommentary {
    const plan = this.planner.plan(events, {
      humanPlayerId: record.humanPlayerId,
      aiCallsUsed: record.aiCommentaryCalls ?? 0,
      aiEnabled: this.aiEnabled,
      countryName: (code) => game.getCountry(code).name,
      playerLabel: (id) => {
        const player = game.getPlayer(id);
        return player.isHuman ? "the human player" : player.name; // an NPC is named after its country; the human's chosen name is never used
      },
    });
    return {
      aiCalls: plan.aiCalls,
      schedule: (saved) => {
        const first = saved[0]?.seq;
        if (first === undefined || plan.lines.length === 0) return;
        const jobs: CommentaryJob[] = plan.lines.flatMap((line) => {
          const event = saved[line.eventIndex];
          return event ? [{ seq: event.seq, facts: line.facts, mode: line.mode }] : [];
        });
        if (jobs.length > 0) this.start(record.id, jobs, record.ownerUid);
      },
    };
  }
}

/**
 * `hook.prepare`, made safe: commentary is never allowed to hold up or break a move. A hook that throws plans nothing,
 * and one that throws while scheduling is ignored (the move is already saved by then).
 */
export function prepareSafely(hook: CommentaryHook, record: GameRecord, game: Game, events: readonly NewEvent[]): PreparedCommentary {
  try {
    const prepared = hook.prepare(record, game, events);
    return {
      aiCalls: Number.isInteger(prepared.aiCalls) && prepared.aiCalls >= 0 ? prepared.aiCalls : 0,
      schedule: (saved) => {
        try {
          prepared.schedule(saved);
        } catch {
          /* the line just will not be written */
        }
      },
    };
  } catch {
    return { aiCalls: 0, schedule: () => {} };
  }
}
