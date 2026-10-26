import type { Game } from "../Game";
import type { GameListItem, GameRecord, GameResult, NewEvent, StoredEvent } from "./records";
import type { ListGamesOptions } from "./listQuery";
import type { NpcSetup } from "../npcSettings";

export interface CreateGameInput {
  ownerUid: string;
  ownerName: string;
  /** A brand-new game: the human owns exactly one country. */
  game: Game;
  /** Difficulty and NPC profiles. If left out, every NPC is balanced and the difficulty is normal. */
  npc?: NpcSetup;
  /** Written in the same step as the game. The first must be of type `game_created`. At most MAX_EVENTS_PER_SAVE. */
  initialEvents: NewEvent[];
}

export interface SaveGameInput {
  gameId: string;
  /** The revision of the record the service loaded. If the stored revision differs, nothing is saved. */
  expectedRevision: number;
  /** The game after the move. Its snapshot becomes the stored truth. */
  game: Game;
  /** Added after the existing events, numbered by the repository. At most MAX_EVENTS_PER_SAVE. */
  newEvents: NewEvent[];
  /** Required when this save ends the game, and refused otherwise (see `checkResult`). */
  result?: GameResult;
  /** Gemini calls this move plans, added to the game's `aiCommentaryCalls` in the same save. Default 0. */
  aiCommentaryCalls?: number;
}

export interface SavedGame {
  record: GameRecord;
  /** The events this call wrote, with their numbers and times. */
  events: StoredEvent[];
}

export interface LoadedGame {
  record: GameRecord;
  /** Rebuilt from the record's snapshot. */
  game: Game;
}

/**
 * Where games are kept. A game and its events are always written together, all or nothing.
 * Events cannot be added any other way, so a game and its event log cannot drift apart.
 */
export interface GameRepository {
  /** Creates a game under a new random id, together with its first events. */
  create(input: CreateGameInput): Promise<SavedGame>;

  /** The stored record, or null if there is no such game. */
  find(gameId: string): Promise<GameRecord | null>;

  /**
   * The stored record and the rebuilt `Game`.
   * @throws GameNotFoundError if there is no such game
   * @throws InvalidGameDataError if the stored snapshot is damaged (the message names the game)
   */
  load(gameId: string): Promise<LoadedGame>;

  /** A user's games, newest first, optionally only those with one status. */
  listForOwner(ownerUid: string, options?: ListGamesOptions): Promise<GameListItem[]>;

  /**
   * Saves a move in one all-or-nothing step: checks the revision, writes the new snapshot and facts,
   * and adds the new events.
   * @throws GameNotFoundError
   * @throws GameConflictError if the stored revision is not `expectedRevision` (nothing is changed)
   * @throws InvalidEventError / TooManyEventsError before anything is written
   * @throws EventSequenceError if the event numbers collide with existing events (nothing is changed)
   */
  save(input: SaveGameInput): Promise<SavedGame>;
}
