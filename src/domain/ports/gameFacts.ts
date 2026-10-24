import { Game } from "../Game";
import { GameRuleError, InvalidGameDataError } from "../errors";
import type { GameCreationFacts, GameListItem, GameLiveFacts, GameRecord } from "./records";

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
}

/** The record for a brand-new game: revision 1, with `eventCount` events already written. */
export function newGameRecord({ id, ownerUid, ownerName, game, eventCount, now }: NewRecordInput): GameRecord {
  return {
    id,
    ownerUid,
    ownerName,
    snapshot: game.snapshot(),
    ...creationFacts(game),
    ...liveFacts(game),
    lastSeq: eventCount,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };
}

/** The record after a save: new snapshot and live facts, `newEventCount` more events, revision + 1. */
export function recordAfterSave(current: GameRecord, game: Game, newEventCount: number, now: Date): GameRecord {
  return {
    ...current,
    snapshot: game.snapshot(),
    ...liveFacts(game),
    lastSeq: current.lastSeq + newEventCount,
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
