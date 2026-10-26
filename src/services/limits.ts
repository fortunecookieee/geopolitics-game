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
