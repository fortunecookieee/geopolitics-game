import "server-only";
import type { Firestore, Query } from "firebase-admin/firestore";
import { InvalidGameDataError } from "@/domain/errors";
import {
  EventSequenceError,
  GameConflictError,
  GameNotFoundError,
  eventId,
  newGameRecord,
  planListQuery,
  rebuildGame,
  recordAfterSave,
  stampEvents,
  toListItem,
  validateNewEvents,
} from "@/domain/ports";
import type {
  CreateGameInput,
  GameListItem,
  GameRecord,
  GameRepository,
  ListGamesOptions,
  LoadedGame,
  SaveGameInput,
  SavedGame,
  StoredEvent,
} from "@/domain/ports";
import { COLLECTIONS } from "./paths";
import { eventDocFromStored, gameDocFromRecord, gameRecordFromDoc } from "./documents";

export interface FirestoreOptions {
  /** The time source; tests pass a manual clock. */
  clock?: () => Date;
}

/** Firestore's error code for "this document already exists" (gRPC ALREADY_EXISTS). */
function isAlreadyExists(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 6 || code === "already-exists";
}

/**
 * The real game store. Every change to a game and its events goes through one Firestore transaction or
 * batch, so it is all or nothing. Give it the Firestore object from `getAdminFirestore()`; building it
 * connects to nothing.
 */
export class FirestoreGameRepository implements GameRepository {
  private readonly clock: () => Date;

  constructor(
    private readonly db: Firestore,
    options: FirestoreOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  private get games() {
    return this.db.collection(COLLECTIONS.games);
  }

  async create(input: CreateGameInput): Promise<SavedGame> {
    requireText(input.ownerUid, "ownerUid");
    requireText(input.ownerName, "ownerName");
    validateNewEvents(input.initialEvents, { firstMustBeGameCreated: true });

    const now = this.clock();
    const ref = this.games.doc(); // Firestore's own random id; nothing is sent yet
    const record = newGameRecord({
      id: ref.id,
      ownerUid: input.ownerUid,
      ownerName: input.ownerName,
      game: input.game,
      npc: input.npc,
      eventCount: input.initialEvents.length,
      now,
    });
    const events = stampEvents(input.initialEvents, 1, now);

    const batch = this.db.batch(); // one atomic commit: the game and its first events
    batch.create(ref, gameDocFromRecord(record));
    for (const event of events) batch.create(ref.collection(COLLECTIONS.events).doc(eventId(event.seq)), eventDocFromStored(event));
    await batch.commit();
    return { record, events };
  }

  async find(gameId: string): Promise<GameRecord | null> {
    const snap = await this.games.doc(gameId).get();
    return snap.exists ? gameRecordFromDoc(snap.id, snap.data()) : null;
  }

  async load(gameId: string): Promise<LoadedGame> {
    const record = await this.find(gameId);
    if (!record) throw new GameNotFoundError(gameId);
    return { record, game: rebuildGame(record) };
  }

  async listForOwner(ownerUid: string, options: ListGamesOptions = {}): Promise<GameListItem[]> {
    const plan = planListQuery(ownerUid, options);
    // Built from the plan, so the query and the indexes in firestore.indexes.json are checked against each other.
    let query: Query = this.games;
    for (const filter of plan.filters) query = query.where(filter.field, filter.op, filter.value);
    for (const order of plan.orderBy) query = query.orderBy(order.field, order.direction);
    const snap = await query.limit(plan.limit).get();
    return snap.docs.map((doc) => toListItem(gameRecordFromDoc(doc.id, doc.data())));
  }

  async save(input: SaveGameInput): Promise<SavedGame> {
    validateNewEvents(input.newEvents);
    const ref = this.games.doc(input.gameId);
    let firstSeq = 0;
    let result: SavedGame | undefined;

    try {
      await this.db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new GameNotFoundError(input.gameId);
        const current = gameRecordFromDoc(snap.id, snap.data());
        if (current.revision !== input.expectedRevision) {
          throw new GameConflictError(input.gameId, input.expectedRevision, current.revision);
        }

        const now = this.clock();
        const record = recordAfterSave(current, input.game, input.newEvents.length, now, input.result, input.aiCommentaryCalls);
        const events: StoredEvent[] = stampEvents(input.newEvents, current.lastSeq + 1, now);
        firstSeq = current.lastSeq + 1;

        tx.set(ref, gameDocFromRecord(record));
        // `create` fails if the number is already taken, which fails the whole transaction.
        for (const event of events) tx.create(ref.collection(COLLECTIONS.events).doc(eventId(event.seq)), eventDocFromStored(event));
        result = { record, events };
      });
    } catch (error) {
      if (isAlreadyExists(error)) throw new EventSequenceError(input.gameId, firstSeq);
      throw error;
    }
    return result!;
  }
}

function requireText(value: unknown, label: string): void {
  if (typeof value !== "string" || value.trim() === "") {
    throw new InvalidGameDataError(`${label} must be a non-empty string`);
  }
}
