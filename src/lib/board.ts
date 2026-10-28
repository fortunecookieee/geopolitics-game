// The game board's logic that needs no screen (task 8.5). THE SERVER IS THE REFEREE: nothing here decides a fight, a
// dice result or who owns what. The board only shows what the server sent: the game view, and the events (whose
// payloads already carry the soldier counts AFTER each step), and it sends intentions back. The numbers a playback
// shows come straight out of those payloads.

export interface PlayerView {
  id: string;
  name: string;
  isHuman: boolean;
  eliminated: boolean;
  countryCount: number;
}
export interface CountryView {
  code: string;
  name: string;
  soldierValue: number;
  ownerId: string;
  soldiers: number;
}
export interface GameResult {
  outcome: "won" | "lost";
  winnerId: string | null;
  winnerName: string | null;
  rounds: number;
  conquests: number;
  countriesConquered: string[];
}
/** What GET /api/games/{id} sends (src/services/gameView.ts). */
export interface GameView {
  id: string;
  ownerName: string;
  status: "in_progress" | "won" | "lost";
  round: number;
  currentPlayerId: string;
  humanPlayerId: string;
  isHumanTurn: boolean;
  winnerId: string | null;
  result: GameResult | null;
  pendingReinforcements: number;
  hasAttackedThisTurn: boolean;
  activeAttack: { attackerCode: string; defenderCode: string } | null;
  conquestPending: boolean;
  players: PlayerView[];
  countries: CountryView[];
  revision: number;
  lastSeq: number;
}
export interface BoardEvent {
  seq: number;
  type: string;
  round: number;
  actorId: string | null;
  payload: Record<string, unknown>;
  reason?: string;
  commentary?: string;
  commentarySource?: "ai" | "template";
  createdAt: string;
}
/** What a move or an advance answers with. */
export interface MoveOutcome {
  game: GameView;
  events: BoardEvent[];
  revision: number;
  moreNpcTurns: boolean;
}

// ---------------------------------------------------------------- what the board shows while events play back

/** The part of the game the board draws. At rest it is exactly the server's state; during a playback it follows the events. */
export interface Display {
  countries: Record<string, { ownerId: string; soldiers: number }>;
  round: number;
  currentPlayerId: string;
}

export function displayOf(game: GameView): Display {
  return {
    countries: Object.fromEntries(game.countries.map((c) => [c.code, { ownerId: c.ownerId, soldiers: c.soldiers }])),
    round: game.round,
    currentPlayerId: game.currentPlayerId,
  };
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** Copies the numbers an event reports into the display. It adds, subtracts and rolls nothing. */
export function applyEvent(d: Display, e: BoardEvent): Display {
  const p = e.payload;
  const next: Display = { ...d, countries: { ...d.countries } };
  const set = (code: string | null, soldiers: number | null, ownerId?: string | null) => {
    if (code === null || !next.countries[code]) return;
    next.countries[code] = { ownerId: ownerId ?? next.countries[code].ownerId, soldiers: soldiers ?? next.countries[code].soldiers };
  };
  switch (e.type) {
    case "turn_started":
      next.round = e.round;
      next.currentPlayerId = str(p.playerId) ?? next.currentPlayerId;
      break;
    case "reinforcements_placed":
      set(str(p.countryCode), num(p.soldiersAfter));
      break;
    case "transfer":
      set(str(p.from), num(p.fromSoldiersAfter));
      set(str(p.to), num(p.toSoldiersAfter));
      break;
    case "battle_round":
      set(str(p.attackerCode), num(p.attackerSoldiersAfter));
      set(str(p.defenderCode), num(p.defenderSoldiersAfter));
      break;
    case "conquest":
      set(str(p.attackerCode), num(p.attackerSoldiersAfter));
      set(str(p.defenderCode), num(p.conqueredSoldiersAfter), str(p.newOwnerId));
      break;
    default:
      break;
  }
  return next;
}

// ---------------------------------------------------------------- players

/** Slot 0 (the human's colour) is the human; the others take slots 1 to 9 in the order of their ids (p0, p1, ...). */
export function ownerSlot(players: readonly PlayerView[], playerId: string): number {
  const human = players.find((p) => p.isHuman);
  if (human?.id === playerId) return 0;
  const others = players.filter((p) => !p.isHuman).map((p) => p.id).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return others.indexOf(playerId) + 1;
}

export function initialOf(name: string): string {
  return (name.trim().charAt(0) || "?").toUpperCase();
}

/** Each player's own country (for their flag), read from the game_created event. */
export function homeCodes(events: readonly BoardEvent[]): Record<string, string> {
  const created = events.find((e) => e.type === "game_created");
  const list = created && Array.isArray(created.payload.countries) ? (created.payload.countries as { code?: unknown; ownerId?: unknown }[]) : [];
  const out: Record<string, string> = {};
  for (const c of list) if (typeof c.code === "string" && typeof c.ownerId === "string") out[c.ownerId] = c.code;
  return out;
}

// ---------------------------------------------------------------- the feed's one-line texts

export interface Names {
  player: (id: string | null) => string;
  country: (code: unknown) => string;
}

export function namesOf(game: GameView): Names {
  return {
    player: (id) => game.players.find((p) => p.id === id)?.name.toUpperCase() ?? "SYSTEM",
    country: (code) => game.countries.find((c) => c.code === code)?.name.toUpperCase() ?? String(code ?? "?").toUpperCase(),
  };
}

export function describeEvent(e: BoardEvent, n: Names): string {
  const p = e.payload;
  const who = n.player(e.actorId);
  switch (e.type) {
    case "game_created":
      return "> CAMPAIGN STARTED";
    case "turn_started":
      return `> ROUND ${e.round}. ${who} TO MOVE`;
    case "reinforcements_placed":
      return `> ${who} REINFORCES ${n.country(p.countryCode)} +${String(p.count)}`;
    case "transfer":
      return `> ${who} MOVES ${String(p.count)} FROM ${n.country(p.from)} TO ${n.country(p.to)}`;
    case "npc_decision":
      return `> ${who} DECIDES`;
    case "attack_started":
      return `> ${n.country(p.attackerCode)} ATTACKS ${n.country(p.defenderCode)}`;
    case "battle_round":
      return `> ${n.country(p.attackerCode)} ${String(p.attackerSoldiersAfter)} : ${String(p.defenderSoldiersAfter)} ${n.country(p.defenderCode)}`;
    case "attack_stopped":
      return p.reason === "failed" ? `> ATTACK ON ${n.country(p.defenderCode)} FAILED` : `> ${who} STOPS THE ATTACK`;
    case "conquest":
      return `> ${who} CONQUERS ${n.country(p.defenderCode)}`;
    case "player_eliminated":
      return `> ${n.player(str(p.playerId))} IS ELIMINATED`;
    case "turn_ended":
      return `> ${who} ENDS THE TURN`;
    case "game_over":
      return p.winnerName ? `> GAME OVER. ${String(p.winnerName).toUpperCase()} WINS` : "> GAME OVER";
    default:
      return `> ${e.type.toUpperCase()}`;
  }
}

/** Events a commentary line can be attached to (the planner writes lines for these). */
export const COMMENTED_TYPES = ["battle_round", "attack_stopped", "conquest", "player_eliminated", "game_over"] as const;
export const wantsCommentary = (e: BoardEvent) => (COMMENTED_TYPES as readonly string[]).includes(e.type);

export function resultLine(game: GameView): string | null {
  if (game.status === "in_progress") return null;
  const r = game.result;
  if (game.status === "won") return `> VICTORY. ALL TEN NATIONS CONQUERED IN ${r?.rounds ?? game.round} ROUNDS.`;
  return `> DEFEAT. ${game.winnerId ? `${(game.players.find((p) => p.id === game.winnerId)?.name ?? "AN RIVAL").toUpperCase()} WINS.` : "YOUR NATION HAS FALLEN."}`;
}

// ---------------------------------------------------------------- talking to the server

export type Failure = "signed_out" | "not_found" | "stale" | "network" | "server";
export const FAILURE_COPY: Record<Failure, string> = {
  signed_out: "> ERROR: YOU ARE SIGNED OUT.",
  not_found: "> ERROR: CAMPAIGN NOT FOUND.",
  stale: "> STATE WAS OUT OF DATE. RELOADED.",
  network: "> ERROR: NO CONNECTION.",
  server: "> ERROR: COULD NOT REACH THE CAMPAIGN. TRY AGAIN.",
};

type Fetch = typeof fetch;
export type Result<T> = { ok: true; value: T } | { ok: false; failure: Failure };

async function call<T>(fetchImpl: Fetch, url: string, init: RequestInit | undefined, read: (body: Record<string, unknown>) => T | null): Promise<Result<T>> {
  let response: Response;
  try {
    response = await fetchImpl(url, init);
  } catch {
    return { ok: false, failure: "network" };
  }
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await response.json();
    if (typeof parsed === "object" && parsed !== null) body = parsed as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (response.ok) {
    const value = read(body);
    return value === null ? { ok: false, failure: "server" } : { ok: true, value };
  }
  if (response.status === 401) return { ok: false, failure: "signed_out" };
  if (response.status === 404) return { ok: false, failure: "not_found" };
  if (response.status === 409 && body.error === "stale_revision") return { ok: false, failure: "stale" };
  return { ok: false, failure: "server" };
}

const auth = (token: string): RequestInit => ({ method: "POST", headers: { Authorization: `Bearer ${token}` } });
const enc = encodeURIComponent;

export const fetchGame = (id: string, f: Fetch = fetch) => call<GameView>(f, `/api/games/${enc(id)}`, undefined, (b) => (b.game as GameView | undefined) ?? null);

/** One page of events after `after` (ascending). */
export const fetchEventsAfter = (id: string, after: number, limit: number, f: Fetch = fetch) =>
  call<{ events: BoardEvent[]; hasMore: boolean; nextAfterSeq: number }>(f, `/api/games/${enc(id)}/events?after=${after}&limit=${limit}`, undefined, (b) =>
    Array.isArray(b.events) ? { events: b.events as BoardEvent[], hasMore: b.hasMore === true, nextAfterSeq: Number(b.nextAfterSeq) || after } : null,
  );

/** The whole history, page by page, at most `maxPages` pages (a bound, never an endless loop). */
export async function fetchAllEvents(id: string, f: Fetch = fetch, maxPages = 20): Promise<Result<BoardEvent[]>> {
  const all: BoardEvent[] = [];
  let after = 0;
  for (let page = 0; page < maxPages; page++) {
    const r = await fetchEventsAfter(id, after, 500, f);
    if (!r.ok) return r;
    all.push(...r.value.events);
    if (!r.value.hasMore) return { ok: true, value: all };
    after = r.value.nextAfterSeq;
  }
  return { ok: true, value: all };
}

/** The ids of the signed-in person's own games (a game in this list is theirs to play). */
export const fetchOwnGameIds = (token: string, f: Fetch = fetch) =>
  call<string[]>(f, "/api/games", { headers: { Authorization: `Bearer ${token}` } }, (b) =>
    Array.isArray(b.games) ? (b.games as { id?: unknown }[]).flatMap((g) => (typeof g.id === "string" ? [g.id] : [])) : null,
  );

/** Plays any NPC turns that are waiting (owner only). Takes no body. */
export const postAdvance = (id: string, token: string, f: Fetch = fetch) =>
  call<MoveOutcome>(f, `/api/games/${enc(id)}/advance`, auth(token), (b) => (b.game ? (b as unknown as MoveOutcome) : null));

// ---------------------------------------------------------------- bounds for the loops that call the server

/** Most `advance` calls one run may make (each plays up to 20 seconds of NPC turns). */
export const MAX_ADVANCE_CALLS = 30;
/** The delays before each of the commentary re-reads (the AI lines are written after the answer has been sent). */
export const COMMENTARY_DELAYS_MS = [1500, 3000, 6000, 12000] as const;
/** Milliseconds one event is shown at 1X; 2X and 4X divide it. */
export const PLAYBACK_MS = 900;
export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];
