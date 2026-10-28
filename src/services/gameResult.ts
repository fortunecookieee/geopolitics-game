import type { Game } from "@/domain/Game";
import { MAX_STORY_ITEMS, type GameStory } from "@/domain/commentary";
import type { EventRepository, GameRecord, GameResult, NewEvent } from "@/domain/ports";

/** What a game's ending is saved with: the result summary, and the events with the story added to `game_over`. */
export interface GameEnding {
  result: GameResult;
  events: NewEvent[];
}

interface Seen {
  type: string;
  round: number;
  actorId: string | null;
  payload: Record<string, unknown>;
}

async function allEvents(events: EventRepository, gameId: string): Promise<Seen[]> {
  const seen: Seen[] = [];
  let after = 0;
  for (;;) {
    const page = await events.listAfter(gameId, after, 500);
    seen.push(...page.events);
    if (!page.hasMore) break;
    after = page.nextAfterSeq;
  }
  return seen;
}

/**
 * The summary written on a game the moment it ends. The human's conquests are counted from the game's own
 * `conquest` events: the ones already saved plus the ones in the save that ends the game.
 */
export async function buildGameResult(events: EventRepository, record: GameRecord, game: Game, newEvents: readonly NewEvent[]): Promise<GameResult> {
  return (await finishGame(events, record, game, newEvents)).result;
}

/**
 * Everything a save that ends a game needs: the result, and the new events with the game's story (boiled down from
 * its public event log) added to the `game_over` event, which is where the end-of-game summary line is attached.
 */
export async function finishGame(events: EventRepository, record: GameRecord, game: Game, newEvents: readonly NewEvent[]): Promise<GameEnding> {
  const history: Seen[] = [...(await allEvents(events, record.id)), ...newEvents];

  const names: string[] = [];
  for (const e of history) {
    if (e.type === "conquest" && e.actorId === record.humanPlayerId && typeof e.payload.defenderName === "string") names.push(e.payload.defenderName);
  }

  const winnerId = game.winnerId;
  const result: GameResult = {
    outcome: game.status === "won" ? "won" : "lost",
    winnerId,
    winnerName: winnerId ? game.getPlayer(winnerId).name : null,
    rounds: game.round,
    conquests: names.length,
    countriesConquered: [...new Set(names)],
    ...(game.resigned ? { resigned: true } : {}),
  };

  const story = buildGameStory(record, game, history);
  return { result, events: newEvents.map((e) => (e.type === "game_over" ? { ...e, payload: { ...e.payload, story } } : e)) };
}

/** The story of a finished game. Names are country names or "the human player": never the human's display name. */
function buildGameStory(record: GameRecord, game: Game, history: readonly Seen[]): GameStory {
  const label = (playerId: unknown): string => {
    const player = typeof playerId === "string" ? game.players().find((p) => p.id === playerId) : undefined;
    return !player ? "an unknown power" : player.isHuman ? "the human player" : player.name;
  };
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    humanCountry: record.humanCountryName,
    attacks: history.filter((e) => e.type === "attack_started").length,
    conquests: history
      .filter((e) => e.type === "conquest")
      .slice(0, MAX_STORY_ITEMS)
      .map((e) => ({ round: e.round, by: label(e.actorId), country: text(e.payload.defenderName) })),
    eliminations: history
      .filter((e) => e.type === "player_eliminated")
      .slice(0, MAX_STORY_ITEMS)
      .map((e) => ({ round: e.round, player: label(e.payload.playerId), by: label(e.payload.byPlayerId) })),
  };
}
