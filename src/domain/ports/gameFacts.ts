import { Game } from "../Game";
import { GameRuleError, InvalidGameDataError } from "../errors";
import { DEFAULT_NPC_DIFFICULTY, DEFAULT_NPC_PROFILE, type NpcProfileName, type NpcSetup } from "../npcSettings";
import type { GameCreationFacts, GameListItem, GameLiveFacts, GameRecord, GameResult } from "./records";

// The ONE place that derives the extra fields from a game. Both the Firestore and the in-memory
// repositories use these functions, so the copies cannot disagree with the snapshot or with each other.

/** Copied once, when the game is created: the human must own exactly their one starting country. */
export function creationFacts(game: Game): GameCreationFacts {
  const human = game.players().find((p) => p.isHuman);
  if (!human) throw new GameRuleError("A game needs a human player");
  const owned = game.countriesOwnedBy(human.id);
  if (owned.length !== 1) {
    throw new GameRuleError(`A new game must start with the human owning exactly one country, found ${owned.length}`);
  }
  return {
    humanPlayerId: human.id,
    humanCountryCode: owned[0].code,
    humanCountryName: owned[0].name,
    countryNames: game.countries().map((c) => c.name.toLowerCase()),
  };
}

/** Copied on every save. */
export function liveFacts(game: Game): GameLiveFacts {
  return {
    status: game.status,
    round: game.round,
    currentPlayerId: game.currentPlayerId,
    winnerId: game.winnerId,
  };
}

export interface NewRecordInput {
  id: string;
  ownerUid: string;
  ownerName: string;
  game: Game;
  eventCount: number;
  now: Date;
  npc?: NpcSetup;
}

/** Balanced / normal for every NPC: used when a game is created without an explicit setup. */
export function defaultNpcSetup(game: Game): NpcSetup {
  const profiles: Record<string, NpcProfileName> = {};
  for (const p of game.players()) if (!p.isHuman) profiles[p.id] = DEFAULT_NPC_PROFILE;
  return { difficulty: DEFAULT_NPC_DIFFICULTY, profiles };
}

/** The record for a brand-new game: revision 1, with `eventCount` events already written. */
export function newGameRecord({ id, ownerUid, ownerName, game, eventCount, now, npc }: NewRecordInput): GameRecord {
  return {
    id,
    ownerUid,
    ownerName,
    snapshot: game.snapshot(),
    npc: structuredClone(npc ?? defaultNpcSetup(game)),
    ...creationFacts(game),
    ...liveFacts(game),
    result: null,
    lastSeq: eventCount,
    aiCommentaryCalls: 0,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * A finished game carries a result summary, and only a finished game does. The summary must agree with the game
 * itself, so the repositories (real and fake) refuse a result that tells a different story.
 */
export function checkResult(game: Game, result: GameResult | undefined): GameResult | null {
  if (!game.isOver) {
    if (result !== undefined) throw new GameRuleError("A game that is still in progress cannot have a result summary");
    return null;
  }
  if (result === undefined) throw new GameRuleError("A finished game must be saved with its result summary");
  const same =
    result.outcome === game.status &&
    (result.resigned === true) === game.resigned &&
    result.winnerId === game.winnerId &&
    result.rounds === game.round &&
    (result.winnerId === null) === (result.winnerName === null) &&
    Number.isInteger(result.conquests) &&
    result.conquests >= result.countriesConquered.length &&
    new Set(result.countriesConquered).size === result.countriesConquered.length;
  if (!same) throw new GameRuleError("The result summary does not match how the game ended");
  return structuredClone(result);
}

/** The record after a save: new snapshot and live facts, `newEventCount` more events, revision + 1. */
export function recordAfterSave(
  current: GameRecord,
  game: Game,
  newEventCount: number,
  now: Date,
  result?: GameResult,
  aiCommentaryCalls = 0,
): GameRecord {
  if (current.status !== "in_progress") throw new GameRuleError("This game is finished and cannot be changed");
  if (!Number.isInteger(aiCommentaryCalls) || aiCommentaryCalls < 0) throw new GameRuleError("aiCommentaryCalls must be a whole number of at least 0");
  return {
    ...current,
    snapshot: game.snapshot(),
    ...liveFacts(game),
    result: checkResult(game, result),
    lastSeq: current.lastSeq + newEventCount,
    aiCommentaryCalls: (current.aiCommentaryCalls ?? 0) + aiCommentaryCalls,
    revision: current.revision + 1,
    updatedAt: now,
  };
}

export function toListItem(record: GameRecord): GameListItem {
  const { snapshot: _snapshot, ...item } = record;
  void _snapshot;
  return item;
}

/** Rebuilds the `Game` from a stored record. A damaged snapshot is reported with the game's id. */
export function rebuildGame(record: GameRecord): Game {
  try {
    return Game.fromSnapshot(record.snapshot);
  } catch (error) {
    if (error instanceof InvalidGameDataError) {
      throw new InvalidGameDataError(
        `the stored game "${record.id}" cannot be loaded: ${error.message.replace(/^Invalid game data: /, "")}`,
      );
    }
    throw error;
  }
}
