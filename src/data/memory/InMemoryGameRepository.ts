import { InvalidGameDataError } from "@/domain/errors";
import {
  GameConflictError,
  GameNotFoundError,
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
} from "@/domain/ports";
import type { InMemoryStore } from "./InMemoryStore";

export interface InMemoryOptions {
  /** The time source; tests pass a manual clock. */
  clock?: () => Date;
  /** Makes new game ids. Defaults to random 20-character ids, the same shape as Firestore's. */
  newId?: () => string;
}

const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** A random 20-character id in the same shape as Firestore's auto-ids. */
export function randomAutoId(): string {
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join("");
}

export class InMemoryGameRepository implements GameRepository {
  private readonly clock: () => Date;
  private readonly newId: () => string;

  constructor(
    private readonly store: InMemoryStore,
    options: InMemoryOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.newId = options.newId ?? randomAutoId;
  }

  async create(input: CreateGameInput): Promise<SavedGame> {
    requireText(input.ownerUid, "ownerUid");
    requireText(input.ownerName, "ownerName");
    validateNewEvents(input.initialEvents, { firstMustBeGameCreated: true });

    const now = this.clock();
    const id = this.newId();
    if (this.store.games.has(id)) throw new Error(`A game with id "${id}" already exists`);
    const record = newGameRecord({
      id,
      ownerUid: input.ownerUid,
      ownerName: input.ownerName,
      game: input.game,
      npc: input.npc,
      eventCount: input.initialEvents.length,
      now,
    });
    const events = stampEvents(input.initialEvents, 1, now);
    this.store.commit({ record, events });
    return structuredClone({ record, events });
  }

  async find(gameId: string): Promise<GameRecord | null> {
    const record = this.store.games.get(gameId);
    return record ? structuredClone(record) : null;
  }

  async load(gameId: string): Promise<LoadedGame> {
    const record = await this.find(gameId);
    if (!record) throw new GameNotFoundError(gameId);
    return { record, game: rebuildGame(record) };
  }

  async listForOwner(ownerUid: string, options: ListGamesOptions = {}): Promise<GameListItem[]> {
    const plan = planListQuery(ownerUid, options);
    const matches = [...this.store.games.values()].filter((record) =>
      plan.filters.every((f) => record[f.field] === f.value),
    );
    // Newest first. (Games created in the same instant have no guaranteed order.)
    matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id));
    return matches.slice(0, plan.limit).map((record) => structuredClone(toListItem(record)));
  }

  async save(input: SaveGameInput): Promise<SavedGame> {
    validateNewEvents(input.newEvents);
    const current = this.store.games.get(input.gameId);
    if (!current) throw new GameNotFoundError(input.gameId);
    if (current.revision !== input.expectedRevision) {
      throw new GameConflictError(input.gameId, input.expectedRevision, current.revision);
    }
    const now = this.clock();
    const record = recordAfterSave(structuredClone(current), input.game, input.newEvents.length, now, input.result, input.aiCommentaryCalls);
    const events = stampEvents(input.newEvents, current.lastSeq + 1, now);
    this.store.commit({ record, events });
    return structuredClone({ record, events });
  }
}

function requireText(value: unknown, label: string): void {
  if (typeof value !== "string" || value.trim() === "") {
    throw new InvalidGameDataError(`${label} must be a non-empty string`);
  }
}
