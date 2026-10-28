// Live viewing (feature 10): how often a spectator's page asks the server whether the game has moved. Plain polling of the
// two public routes (GET /api/games/{id} and GET /api/games/{id}/events); no listeners, no extra server code.

/** The fastest the page asks: right after something changed. */
export const LIVE_MIN_MS = 3000;
/** The slowest: when nothing has happened for a while, or the server keeps failing. */
export const LIVE_MAX_MS = 30000;

export type LiveResult = "changed" | "same" | "error";

/** The wait before the next question. A change goes back to the fast rate; idle or failing doubles the wait up to the cap. */
export function nextDelay(current: number, result: LiveResult): number {
  if (result === "changed") return LIVE_MIN_MS;
  return Math.min(Math.max(current, LIVE_MIN_MS) * 2, LIVE_MAX_MS);
}
