import type { Game } from "@/domain/Game";
import type { EventRepository, GameRecord, GameResult, NewEvent } from "@/domain/ports";

/**
 * The summary written on a game the moment it ends. The human's conquests are counted from the game's own
 * `conquest` events: the ones already saved plus the ones in the save that ends the game.
 */
export async function buildGameResult(events: EventRepository, record: GameRecord, game: Game, newEvents: readonly NewEvent[]): Promise<GameResult> {
  const names: string[] = [];
  const note = (type: string, actorId: string | null, payload: Record<string, unknown>) => {
    if (type === "conquest" && actorId === record.humanPlayerId && typeof payload.defenderName === "string") names.push(payload.defenderName);
  };
  let after = 0;
  for (;;) {
    const page = await events.listAfter(record.id, after, 500);
    for (const e of page.events) note(e.type, e.actorId, e.payload);
    if (!page.hasMore) break;
    after = page.nextAfterSeq;
  }
  for (const e of newEvents) note(e.type, e.actorId, e.payload);

  const winnerId = game.winnerId;
  return {
    outcome: game.status === "won" ? "won" : "lost",
    winnerId,
    winnerName: winnerId ? game.getPlayer(winnerId).name : null,
    rounds: game.round,
    conquests: names.length,
    countriesConquered: [...new Set(names)],
  };
}
