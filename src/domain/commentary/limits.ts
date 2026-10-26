// The numbers that keep the AI commentary inside the free Gemini allowance. All of them in one place so they can be
// found and changed. Google's documentation does not publish free-tier numbers (it points to the account's own rate
// limit page in AI Studio). The owner's AI Studio page (2026-10-26) shows, for Gemini 3.5 Flash Lite: 15 requests a
// minute, 250K tokens a minute and 500 requests a day. The numbers below stay well inside that, and a trip over a
// real limit only means a template line is shown instead.

/** The most Gemini calls one game may use in total. */
export const MAX_AI_CALLS_PER_GAME = 40;
/** Part of that total kept for conquests, eliminations and the end of the game: routine lines stop this many sooner. */
export const AI_CALLS_RESERVED_FOR_KEY_MOMENTS = 12;
/** The most Gemini calls the whole server makes in one minute (a sliding minute, kept in memory per server instance). */
export const MAX_AI_CALLS_PER_MINUTE = 10;
/** A Gemini call that has not answered after this long is given up on and a template line is used. */
export const GEMINI_TIMEOUT_MS = 4_000;
/** One background job stops asking Gemini after this long (the rest get template lines), well inside the route's 60 s. */
export const COMMENTARY_JOB_BUDGET_MS = 40_000;
/** The most characters of commentary kept. */
export const MAX_COMMENTARY_CHARS = 300;
/** The most sentences of commentary kept. */
export const MAX_COMMENTARY_SENTENCES = 2;
/** After Google answers "quota used up" (HTTP 429), no Gemini call is made for this long: template lines only. */
export const QUOTA_BREAKER_MS = 5 * 60_000;
/** The end-of-game summary may be longer than a battle line: this many characters... */
export const MAX_SUMMARY_CHARS = 600;
/** ...and this many sentences. */
export const MAX_SUMMARY_SENTENCES = 5;
