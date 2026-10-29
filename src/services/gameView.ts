import { Game } from "@/domain/Game";
import type { CountryView, PlayerView } from "@/domain/Game";
import type { AttackPair } from "@/domain/Game";
import type { NpcSetup } from "@/domain/npcSettings";
import { ABANDONED_AFTER_MS } from "./limits";
import type { CommentarySource, GameListItem, GameRecord, GameResult, StoredEvent } from "@/domain/ports";

// What the API sends to browsers. All of it is public (anyone with the link may see a game), and none of it contains
// a Firebase uid: `ownerUid` stays on the stored game and is never put in a view.

export interface GameView {
  id: string;
  ownerName: string;
  status: GameRecord["status"];
  round: number;
  currentPlayerId: string;
  humanPlayerId: string;
  isHumanTurn: boolean;
  winnerId: string | null;
  result: GameResult | null;
  /** The reinforcements the current player still has to place. */
  pendingReinforcements: number;
  hasAttackedThisTurn: boolean;
  /** The attack in progress (it survives a closed browser), or null. */
  activeAttack: AttackPair | null;
  /** True when the defender is on 0 and the conquest must be settled. */
  conquestPending: boolean;
  players: PlayerView[];
  countries: CountryView[];
  /** The difficulty and each NPC's profile (public); null for a game saved before profiles existed. */
  npc: NpcSetup | null;
  /** The number every move must send back, so a stale or repeated request is refused. */
  revision: number;
  lastSeq: number;
  createdAt: string;
  updatedAt: string;
}

export function buildGameView(record: GameRecord, game: Game = Game.fromSnapshot(record.snapshot)): GameView {
  return {
    id: record.id,
    ownerName: record.ownerName,
    status: game.status,
    round: game.round,
    currentPlayerId: game.currentPlayerId,
    humanPlayerId: record.humanPlayerId,
    isHumanTurn: !game.isOver && game.currentPlayerId === record.humanPlayerId,
    winnerId: game.winnerId,
    result: record.result,
    pendingReinforcements: game.pendingReinforcements,
    hasAttackedThisTurn: game.hasAttackedThisTurn,
    activeAttack: game.activeAttack,
    conquestPending: game.pendingConquest !== null,
    players: game.players(),
    countries: game.countries(),
    npc: record.npc ?? null,
    revision: record.revision,
    lastSeq: record.lastSeq,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** One row of "my games". */
export interface GameSummary {
  id: string;
  humanCountryCode: string;
  humanCountryName: string;
  /** The difficulty chosen at the start; null for a game saved before it was recorded. */
  difficulty: NpcSetup["difficulty"] | null;
  status: GameRecord["status"];
  round: number;
  isYourTurn: boolean;
  result: GameResult | null;
  /** In progress, but nothing has happened for ABANDONED_AFTER_DAYS (worked out when listed; nothing is stored). */
  abandoned: boolean;
  createdAt: string;
  updatedAt: string;
}

/** True for a game still in progress whose last move was more than ABANDONED_AFTER_DAYS ago. */
export function isAbandoned(item: Pick<GameListItem, "status" | "updatedAt">, now: number): boolean {
  return item.status === "in_progress" && now - item.updatedAt.getTime() > ABANDONED_AFTER_MS;
}

export function buildGameSummary(item: GameListItem, now: number = Date.now()): GameSummary {
  return {
    id: item.id,
    humanCountryCode: item.humanCountryCode,
    humanCountryName: item.humanCountryName,
    difficulty: item.npc?.difficulty ?? null,
    status: item.status,
    round: item.round,
    isYourTurn: item.status === "in_progress" && item.currentPlayerId === item.humanPlayerId,
    result: item.result,
    abandoned: isAbandoned(item, now),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export interface PublicEvent {
  seq: number;
  type: StoredEvent["type"];
  round: number;
  actorId: string | null;
  payload: Record<string, unknown>;
  reason?: string;
  commentary?: string;
  commentarySource?: CommentarySource;
  createdAt: string;
}

export function toPublicEvent(event: StoredEvent): PublicEvent {
  const out: PublicEvent = {
    seq: event.seq,
    type: event.type,
    round: event.round,
    actorId: event.actorId,
    payload: event.payload,
    createdAt: event.createdAt.toISOString(),
  };
  if (event.reason !== undefined) out.reason = event.reason;
  if (event.commentary !== undefined) out.commentary = event.commentary;
  if (event.commentarySource !== undefined) out.commentarySource = event.commentarySource;
  return out;
}
