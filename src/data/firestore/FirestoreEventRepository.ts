import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import {
  DEFAULT_EVENT_PAGE_SIZE,
  EventNotFoundError,
  MAX_EVENT_PAGE_SIZE,
  eventId,
  validateCommentary,
  validateCommentarySource,
} from "@/domain/ports";
import type { CommentarySource, EventPage, EventRepository, StoredEvent } from "@/domain/ports";
import { COLLECTIONS } from "./paths";
import { storedEventFromDoc } from "./documents";

export class FirestoreEventRepository implements EventRepository {
  constructor(private readonly db: Firestore) {}

  private events(gameId: string) {
    return this.db.collection(COLLECTIONS.games).doc(gameId).collection(COLLECTIONS.events);
  }

  async listAfter(gameId: string, afterSeq: number, limit: number = DEFAULT_EVENT_PAGE_SIZE): Promise<EventPage> {
    if (!Number.isInteger(afterSeq) || afterSeq < 0) throw new RangeError(`afterSeq must be a whole number of at least 0, got ${afterSeq}`);
    if (!Number.isInteger(limit) || limit < 1) throw new RangeError(`limit must be a whole number of at least 1, got ${limit}`);
    const size = Math.min(limit, MAX_EVENT_PAGE_SIZE);

    // Asks for one more than the page, to learn whether there is another page.
    const snap = await this.events(gameId)
      .where("seq", ">", afterSeq)
      .orderBy("seq")
      .limit(size + 1)
      .get();
    const events = snap.docs.slice(0, size).map((doc) => storedEventFromDoc(gameId, doc.id, doc.data()));
    return {
      events,
      hasMore: snap.docs.length > size,
      nextAfterSeq: events.length > 0 ? events[events.length - 1].seq : afterSeq,
    };
  }

  async get(gameId: string, seq: number): Promise<StoredEvent | null> {
    if (!Number.isInteger(seq) || seq < 1) return null;
    const snap = await this.events(gameId).doc(eventId(seq)).get();
    return snap.exists ? storedEventFromDoc(gameId, snap.id, snap.data()) : null;
  }

  async attachCommentary(gameId: string, seq: number, text: string, source: CommentarySource): Promise<boolean> {
    if (!Number.isInteger(seq) || seq < 1) throw new EventNotFoundError(gameId, seq);
    const ref = this.events(gameId).doc(eventId(seq));
    const commentary = validateCommentary(text);
    const commentarySource = validateCommentarySource(source);
    let attached = false;
    // A small transaction on this ONE event document. The game document is never read or written.
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new EventNotFoundError(gameId, seq);
      if (snap.get("commentary") !== undefined) {
        attached = false;
        return;
      }
      tx.update(ref, { commentary, commentarySource });
      attached = true;
    });
    return attached;
  }
}
