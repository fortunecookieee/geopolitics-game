import type { GameSnapshot, GameStatus } from "../Game";
import type { NpcSetup } from "../npcSettings";

// ---------------------------------------------------------------- limits (named so they can be found and changed)

/** The most events one save (or the creation of a game) may add. Keeps every save far below Firestore's write limits. */
export const MAX_EVENTS_PER_SAVE = 400;
/** The most bytes of JSON one event's payload may hold. */
export const MAX_EVENT_PAYLOAD_BYTES = 20_000;
export const MAX_COMMENTARY_LENGTH = 600;
export const MAX_REASON_LENGTH = 500;
/** The most games one "my games" list returns. */
export const MAX_GAMES_LISTED = 100;
export const DEFAULT_EVENT_PAGE_SIZE = 200;
export const MAX_EVENT_PAGE_SIZE = 500;
/** Events are stored under zero-padded numbers, e.g. "000042", so alphabetical order is numeric order. */
export const EVENT_ID_DIGITS = 6;

// ---------------------------------------------------------------- events

export const EVENT_TYPES = [
  "game_created",
  "turn_started",
  "reinforcements_placed",
  "transfer",
  "npc_decision",
  "attack_started",
  "battle_round",
  "attack_stopped",
  "conquest",
  "player_eliminated",
  "player_resigned",
  "turn_ended",
  "game_over",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

/** Who wrote an event's commentary: the AI model, or the built-in template commentator. */
export const COMMENTARY_SOURCES = ["ai", "template"] as const;
export type CommentarySource = (typeof COMMENTARY_SOURCES)[number];

/** An event as the service describes it. The repository numbers it and stamps the time. */
export interface NewEvent {
  type: EventType;
  round: number;
  actorId: string | null;
  /** Plain data only (see `validateNewEvents`). */
  payload: Record<string, unknown>;
  /** An NPC decision's one-sentence justification. */
  reason?: string;
}

export interface StoredEvent extends NewEvent {
  /** 1, 2, 3, ... with no gaps. */
  seq: number;
  /** Added later by `EventRepository.attachCommentary`, together with `commentarySource`. */
  commentary?: string;
  /** Who wrote `commentary`. Present exactly when `commentary` is. */
  commentarySource?: CommentarySource;
  createdAt: Date;
}

export interface EventPage {
  /** In ascending `seq` order. */
  events: StoredEvent[];
  /** True if there are more events after this page. */
  hasMore: boolean;
  /** Pass this as `afterSeq` to get the next page. */
  nextAfterSeq: number;
}

// ---------------------------------------------------------------- games

/** Facts copied from the game once, when it is created. They never change afterwards. */
export interface GameCreationFacts {
  humanPlayerId: string;
  /** The country the human picked. */
  humanCountryCode: string;
  humanCountryName: string;
  /** All 10 country names in lower case, for the "search by country" box. */
  countryNames: string[];
}

/** Facts copied from the snapshot on every save, so list screens do not need the whole snapshot. */
export interface GameLiveFacts {
  status: GameStatus;
  round: number;
  currentPlayerId: string;
  winnerId: string | null;
}

/**
 * The summary written once, when a game ends. Public, like everything on the game document.
 * (A loss ends the game when the human has no countries left, assumption A3, so there is no winner to name.)
 */
export interface GameResult {
  outcome: "won" | "lost";
  /** The player who owns every country (the human), or null for a loss. */
  winnerId: string | null;
  winnerName: string | null;
  /** The round the game ended in. */
  rounds: number;
  /** How many times the human conquered a country (taking one back counts again). */
  conquests: number;
  /** The names of the different countries the human conquered, in the order they first did. */
  countriesConquered: string[];
  /** True when the human resigned (the outcome is then "lost" with no winner). Absent on older games. */
  resigned?: boolean;
}

/** What is stored for one game. `snapshot` is the source of truth; the other facts are derived from it. */
export interface GameRecord extends GameCreationFacts, GameLiveFacts {
  id: string;
  ownerUid: string;
  ownerName: string;
  snapshot: GameSnapshot;
  /**
   * The difficulty and each NPC's profile, chosen when the game was created and never changed. Public like the rest of
   * the game. Missing on games saved before NPC profiles existed (they play as balanced / normal).
   */
  npc?: NpcSetup;
  /** Null while the game is in progress; written in the same save that ends it, and never changed after. */
  result: GameResult | null;
  /** Sequence number of the newest event. */
  lastSeq: number;
  /**
   * How many Gemini calls this game has been given so far (planned in the same save as the move, so no events are read
   * to count). Capped by MAX_AI_CALLS_PER_GAME. Games saved before commentary existed read as 0.
   */
  aiCommentaryCalls: number;
  /** Starts at 1 and goes up by 1 on every save. Used to refuse two moves that race each other. */
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

/** A row in "my games": everything except the (large) snapshot. */
export type GameListItem = Omit<GameRecord, "snapshot">;

// ---------------------------------------------------------------- countries

export interface CountryRecord {
  /** ISO 3166-1 alpha-2 code; also the document id. */
  code: string;
  /** Display name, e.g. "Vatican City". */
  name: string;
  /** The name exactly as printed on the Worldometers page, e.g. "Holy See". */
  sourceName: string;
  sourceRank: number;
  population: number;
  soldierValue: number;
  continent: string;
  flag: string;
}
