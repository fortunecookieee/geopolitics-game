import type { CommentarySource, EventPage, StoredEvent } from "./records";

/** Reads a game's events, and attaches commentary to them. Events are added only through `GameRepository`. */
export interface EventRepository {
  /**
   * Events with a number greater than `afterSeq`, in ascending order, at most `limit` of them
   * (default DEFAULT_EVENT_PAGE_SIZE, clamped to MAX_EVENT_PAGE_SIZE). A game with no such events,
   * or no game at all, gives an empty page.
   * @throws RangeError if afterSeq is not a whole number of at least 0, or limit is not a whole number of at least 1
   */
  listAfter(gameId: string, afterSeq: number, limit?: number): Promise<EventPage>;

  /** One event, or null. */
  get(gameId: string, seq: number): Promise<StoredEvent | null>;

  /**
   * Attaches commentary and who wrote it ("ai" or "template") to one event, once. Changes only that event: never the
   * game record or its revision.
   * @returns true if attached, false if the event already had commentary (which is left as it was)
   * @throws EventNotFoundError
   * @throws InvalidEventError if the text is empty or too long, or the source is not "ai" or "template"
   */
  attachCommentary(gameId: string, seq: number, text: string, source: CommentarySource): Promise<boolean>;
}
