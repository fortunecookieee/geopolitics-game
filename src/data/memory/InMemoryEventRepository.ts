import {
  DEFAULT_EVENT_PAGE_SIZE,
  EventNotFoundError,
  MAX_EVENT_PAGE_SIZE,
  validateCommentary,
  validateCommentarySource,
} from "@/domain/ports";
import type { CommentarySource, EventPage, EventRepository, StoredEvent } from "@/domain/ports";
import type { InMemoryStore } from "./InMemoryStore";

export class InMemoryEventRepository implements EventRepository {
  constructor(private readonly store: InMemoryStore) {}

  async listAfter(gameId: string, afterSeq: number, limit: number = DEFAULT_EVENT_PAGE_SIZE): Promise<EventPage> {
    if (!Number.isInteger(afterSeq) || afterSeq < 0) throw new RangeError(`afterSeq must be a whole number of at least 0, got ${afterSeq}`);
    if (!Number.isInteger(limit) || limit < 1) throw new RangeError(`limit must be a whole number of at least 1, got ${limit}`);
    const size = Math.min(limit, MAX_EVENT_PAGE_SIZE);

    const later = [...(this.store.events.get(gameId)?.values() ?? [])]
      .filter((e) => e.seq > afterSeq)
      .sort((a, b) => a.seq - b.seq);
    const events = later.slice(0, size).map((e) => structuredClone(e));
    return { events, hasMore: later.length > size, nextAfterSeq: events.length > 0 ? events[events.length - 1].seq : afterSeq };
  }

  async get(gameId: string, seq: number): Promise<StoredEvent | null> {
    const event = this.store.events.get(gameId)?.get(seq);
    return event ? structuredClone(event) : null;
  }

  async attachCommentary(gameId: string, seq: number, text: string, source: CommentarySource): Promise<boolean> {
    const event = this.store.events.get(gameId)?.get(seq);
    if (!event) throw new EventNotFoundError(gameId, seq);
    const commentary = validateCommentary(text);
    const commentarySource = validateCommentarySource(source);
    if (event.commentary !== undefined) return false;
    event.commentary = commentary;
    event.commentarySource = commentarySource; // only this event; the game record is not touched
    return true;
  }
}
