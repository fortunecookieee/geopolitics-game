import { EventSequenceError } from "@/domain/ports";
import type { GameRecord, StoredEvent } from "@/domain/ports";

/**
 * The "database" behind the in-memory repositories. The game repository and the event repository share one
 * store, just as the real ones share one Firestore, so a save writes the game and its events together.
 * No Firebase here: used by tests and for development without a database.
 */
export class InMemoryStore {
  readonly games = new Map<string, GameRecord>();
  readonly events = new Map<string, Map<number, StoredEvent>>();
  private crash: Error | null = null;

  /** Test hook: the next commit fails after every check has passed, to prove a failed save changes nothing. */
  crashDuringNextCommit(error: Error = new Error("simulated crash during commit")): void {
    this.crash = error;
  }

  /**
   * Writes a game record and new events as ONE step: everything is staged and checked first, and only then
   * swapped in. If anything fails, nothing at all is written.
   */
  commit(write: { record: GameRecord; events: StoredEvent[] }): void {
    const gameId = write.record.id;
    const staged = new Map(this.events.get(gameId) ?? []);
    for (const event of write.events) {
      if (staged.has(event.seq)) throw new EventSequenceError(gameId, write.events[0].seq);
      staged.set(event.seq, structuredClone(event));
    }
    if (this.crash) {
      const error = this.crash;
      this.crash = null;
      throw error;
    }
    this.events.set(gameId, staged);
    this.games.set(gameId, structuredClone(write.record));
  }
}
