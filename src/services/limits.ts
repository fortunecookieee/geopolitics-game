/**
 * A game still "in progress" with no move for this long is ABANDONED: it stops counting towards the limit below, and the
 * game list marks it. This is worked out from the game's last-updated time whenever it is needed (listing, starting a
 * game); there is no scheduler and nothing is written. Making a move in it makes it active again.
 */
export const ABANDONED_AFTER_DAYS = 30;
export const ABANDONED_AFTER_MS = ABANDONED_AFTER_DAYS * 24 * 60 * 60_000;

/** The most games one user may have in progress at once. A new game is refused (with a clear message) at this number. */
export const MAX_IN_PROGRESS_GAMES = 10;

/**
 * How long one request may keep playing NPC turns before it saves what it has and says "more to play".
 *
 * Sized from Vercel's documentation (checked 2026-10-26, "Configuring Maximum Duration"): with Fluid Compute, which
 * is on by default, a free (Hobby) function may run up to 300 seconds; without it the older limit was 60 seconds. We
 * plan for the smaller number: routes that play NPC turns set `maxDuration = 60`, and this budget is 20 seconds.
 * The budget is checked BETWEEN turns, and one turn is a single read and a single save (well under a few seconds),
 * so a request finishes comfortably inside the limit and the browser asks again with `/advance` if more is waiting.
 */
export const NPC_TIME_BUDGET_MS = 20_000;
/** The `maxDuration` (seconds) that routes playing NPC turns declare. */
export const NPC_ROUTE_MAX_DURATION_SECONDS = 60;

/**
 * Rate limits (fixed windows, counted in Firestore). All of them sit far above normal play: a person making moves as fast as
 * they can click, with two tabs open, stays well under them; NPC turns at 4X speed are only a display speed, they cost no
 * requests. They exist to stop a script in a loop.
 */
export interface RateRule {
  /** Name used in the counter's key. */
  name: string;
  limit: number;
  windowMs: number;
}
/** Starting games: per signed-in user. */
export const RATE_CREATE: RateRule = { name: "create", limit: 10, windowMs: 60 * 60_000 };
/** Every move (reinforce, transfer, attack, skip, advance, conquest, resign): per signed-in user, all games together. */
export const RATE_MOVE: RateRule = { name: "move", limit: 120, windowMs: 60_000 };
/** The signed-in user's own game list: per user. */
export const RATE_READ_USER: RateRule = { name: "read-user", limit: 300, windowMs: 60_000 };
/** The public reads (a game, its events, the country list): per IP address. Looser, because a classroom can share one address and a spectator polls every few seconds. */
export const RATE_READ_IP: RateRule = { name: "read-ip", limit: 600, windowMs: 60_000 };
/** AI commentary (Gemini) calls per signed-in user per 24 hours, all their games together. Two full games' worth (the per-game cap is 40). Over it, template lines are written instead. */
export const RATE_AI_DAILY: RateRule = { name: "ai-daily", limit: 80, windowMs: 24 * 60 * 60_000 };
