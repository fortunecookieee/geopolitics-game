// The game board's logic that needs no screen (task 8.5). THE SERVER IS THE REFEREE: nothing here decides a fight, a
// dice result or who owns what. The board only shows what the server sent: the game view, and the events (whose
// payloads already carry the soldier counts AFTER each step), and it sends intentions back. The numbers a playback
// shows come straight out of those payloads.

import { aliasGame } from "@/lib/ownerAlias";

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
  /** True when the owner resigned. */
  resigned?: boolean;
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
  /** The difficulty and each rival's personality label (public; by in-game player id). Null for a game saved before profiles existed. */
  npc?: { difficulty: string; profiles: Record<string, string> } | null;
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

export const PROFILE_LABELS: Record<string, string> = { aggressive: "AGGRESSIVE", balanced: "BALANCED", defensive: "DEFENSIVE" };

/** A rival's personality label, or null for the human, an unknown id or a game saved without profiles. Only the label is shown, never the numbers behind it. */
export function profileOf(game: Pick<GameView, "npc" | "players">, playerId: string): string | null {
  if (game.players.find((p) => p.id === playerId)?.isHuman) return null;
  const name = game.npc?.profiles?.[playerId];
  return typeof name === "string" ? (PROFILE_LABELS[name] ?? null) : null;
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
    case "player_resigned":
      return `> ${who} RESIGNS`;
    case "game_over":
      return p.winnerName ? `> GAME OVER. ${typeof p.winnerId === "string" ? n.player(p.winnerId) : String(p.winnerName).toUpperCase()} WINS` : "> GAME OVER";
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
  if (game.result?.resigned) return "> CAMPAIGN RESIGNED. YOUR NATION STOOD DOWN.";
  if (game.status === "won") return `> VICTORY. ALL TEN NATIONS CONQUERED IN ${r?.rounds ?? game.round} ROUNDS.`;
  return `> DEFEAT. ${game.winnerId ? `${(game.players.find((p) => p.id === game.winnerId)?.name ?? "A RIVAL").toUpperCase()} WINS.` : "YOUR NATION HAS FALLEN."}`;
}

// ---------------------------------------------------------------- talking to the server

export type Failure = "signed_out" | "not_found" | "stale" | "network" | "server" | "refused" | "forbidden" | "not_turn";
export const FAILURE_COPY: Record<Failure, string> = {
  signed_out: "> ERROR: YOU ARE SIGNED OUT.",
  not_found: "> ERROR: CAMPAIGN NOT FOUND.",
  stale: "> STATE WAS OUT OF DATE. RELOADED.",
  network: "> ERROR: NO CONNECTION.",
  server: "> ERROR: COULD NOT REACH THE CAMPAIGN. TRY AGAIN.",
  refused: "> ERROR: ACTION REFUSED. STATE RELOADED.",
  forbidden: "> ERROR: ONLY THE OWNER CAN PLAY THIS CAMPAIGN.",
  not_turn: "> ERROR: IT IS NOT YOUR TURN. STATE RELOADED.",
};

type Fetch = typeof fetch;
export type Result<T> = { ok: true; value: T } | { ok: false; failure: Failure };

export async function call<T>(fetchImpl: Fetch, url: string, init: RequestInit | undefined, read: (body: Record<string, unknown>) => T | null): Promise<Result<T>> {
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
  if (response.status === 409) return { ok: false, failure: "not_turn" };
  if (response.status === 403) return { ok: false, failure: "forbidden" };
  if (response.status === 422) return { ok: false, failure: "refused" };
  return { ok: false, failure: "server" };
}

const auth = (token: string): RequestInit => ({ method: "POST", headers: { Authorization: `Bearer ${token}` } });
const enc = encodeURIComponent;

const aliasOutcome = (b: Record<string, unknown>): MoveOutcome => {
  const o = b as unknown as MoveOutcome;
  return { ...o, game: aliasGame(o.game) };
};

export const fetchGame = (id: string, f: Fetch = fetch) => call<GameView>(f, `/api/games/${enc(id)}`, undefined, (b) => (b.game ? aliasGame(b.game as GameView) : null));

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
  call<MoveOutcome>(f, `/api/games/${enc(id)}/advance`, auth(token), (b) => (b.game ? aliasOutcome(b) : null));

/** The routes a human move can call (each is `POST /api/games/{id}/<path>`; every body carries the revision the board last saw). */
export type MovePath = "reinforce" | "transfer" | "attack/start" | "attack/roll" | "attack/stop" | "conquest" | "skip" | "resign";

/** Sends one intention. The answer is the server's: the board never sends a result. */
export const postMove = (id: string, path: MovePath, token: string, body: Record<string, unknown>, f: Fetch = fetch) =>
  call<MoveOutcome>(f, `/api/games/${enc(id)}/${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }, (b) =>
    b.game ? aliasOutcome(b) : null,
  );

// ---------------------------------------------------------------- what the human may do right now (display only; the server still decides)

export type Phase = "watching" | "conquest" | "battle" | "reinforce" | "main";

export interface Command {
  phase: Phase;
  /** Why an action is unavailable, as a terse line; absent when it is available. */
  attackBlocked?: string;
  transferBlocked?: string;
  endTurnBlocked?: string;
}

export const reinforcementsText = (n: number) => `${n} ${n === 1 ? "REINFORCEMENT" : "REINFORCEMENTS"}`;

/**
 * The actions to OFFER, read from the flags the server sent (whose turn, the allowance still to place, the attack in
 * progress, one attack per turn). It exists to hide impossible choices and say why; every action is checked again by
 * the server, which is the only referee.
 */
export function commandOf(game: GameView, canAct: boolean): Command {
  if (!canAct) return { phase: "watching" };
  const mine = game.countries.filter((c) => c.ownerId === game.humanPlayerId);
  const hasStrong = mine.some((c) => c.soldiers >= 2);
  if (game.conquestPending) return { phase: "conquest" };
  if (game.activeAttack) return { phase: "battle", transferBlocked: "LOCKED DURING AN ATTACK", endTurnBlocked: "STOP THE ATTACK FIRST" };
  const placeFirst = game.pendingReinforcements > 0 ? `PLACE ${reinforcementsText(game.pendingReinforcements)} FIRST` : undefined;
  return {
    phase: placeFirst ? "reinforce" : "main",
    attackBlocked: placeFirst ?? (game.hasAttackedThisTurn ? "ONE ATTACK PER TURN" : !hasStrong ? "NEEDS A COUNTRY WITH 2 SOLDIERS" : undefined),
    transferBlocked: mine.length < 2 ? "NEEDS TWO COUNTRIES" : !hasStrong ? "NEEDS A COUNTRY WITH 2 SOLDIERS" : undefined,
    endTurnBlocked: placeFirst,
  };
}

// ---------------------------------------------------------------- the battle panel reads the events (it computes nothing)

export interface Round {
  /** The event number of this roll (a new roll has a new number). */
  seq: number;
  /** Soldiers before this roll, as the server reported them (the previous step's numbers). */
  attackerBefore: number | null;
  defenderBefore: number | null;
  attackerAfter: number | null;
  defenderAfter: number | null;
  pairings: { attackerDie: number; defenderDie: number; winner: string }[];
  attackerLosses: number | null;
  defenderLosses: number | null;
  outcome: string | null;
}
export interface Battle {
  /** Who started the attack (a player id). */
  actorId: string | null;
  attackerCode: string;
  defenderCode: string;
  startAttacker: number | null;
  startDefender: number | null;
  last: Round | null;
  ended: "failed" | "stopped" | "conquered" | null;
}

/** The latest attack in the events shown so far (anyone's): its two countries, and its last roll with the numbers before and after. */
export function battleOf(events: readonly BoardEvent[]): Battle | null {
  let start = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === "attack_started") {
      start = i;
      break;
    }
  }
  if (start < 0) return null;
  const p = events[start].payload;
  const battle: Battle = {
    actorId: events[start].actorId,
    attackerCode: String(p.attackerCode),
    defenderCode: String(p.defenderCode),
    startAttacker: num(p.attackerSoldiers),
    startDefender: num(p.defenderSoldiers),
    last: null,
    ended: null,
  };
  let prevA = battle.startAttacker;
  let prevD = battle.startDefender;
  for (const e of events.slice(start + 1)) {
    const q = e.payload;
    if (e.type === "battle_round") {
      battle.last = {
        seq: e.seq,
        attackerBefore: prevA,
        defenderBefore: prevD,
        attackerAfter: num(q.attackerSoldiersAfter),
        defenderAfter: num(q.defenderSoldiersAfter),
        pairings: Array.isArray(q.pairings) ? (q.pairings as Round["pairings"]) : [],
        attackerLosses: num(q.attackerLosses),
        defenderLosses: num(q.defenderLosses),
        outcome: str(q.outcome),
      };
      prevA = battle.last.attackerAfter;
      prevD = battle.last.defenderAfter;
    } else if (e.type === "attack_stopped") battle.ended = q.reason === "failed" ? "failed" : "stopped";
    else if (e.type === "conquest") battle.ended = "conquered";
  }
  return battle;
}

// ---------------------------------------------------------------- the one-line hint, commentary and standings

export interface HintInput {
  game: GameView;
  command: Command;
  spectating: boolean;
  /** Rivals are playing, or events are still being shown. */
  waiting: boolean;
  mode: "attack" | "transfer" | "reinforce" | null;
  from: string | null;
  to: string | null;
  amount: number;
  /** The attack in progress has had at least one roll. */
  rolled: boolean;
}

/** The one line that always says what to do next. It reads the same state the buttons do; it decides nothing. */
export function nextHint(h: HintInput): string {
  const { game, command: c } = h;
  if (game.status !== "in_progress") return "> GAME OVER.";
  if (h.spectating) return "> SPECTATING.";
  if (h.waiting || c.phase === "watching") return "> WAITING FOR RIVALS...";
  if (c.phase === "conquest") return "> NEXT: CHOOSE EXTRA SOLDIERS, THEN CONFIRM CONQUEST";
  if (c.phase === "battle") return h.rolled ? "> NEXT: ROLL AGAIN OR STOP THE ATTACK (STOPPING ENDS YOUR TURN)" : "> NEXT: ROLL THE DICE";
  if (c.phase === "reinforce") {
    return h.to ? `> NEXT: PRESS PLACE ${h.amount}` : `> NEXT: PLACE ${reinforcementsText(game.pendingReinforcements)} (PICK A COUNTRY)`;
  }
  if (h.mode === "attack") return !h.from ? "> NEXT: PICK YOUR ATTACKER (2+ SOLDIERS)" : !h.to ? "> NEXT: PICK A TARGET" : "> NEXT: PRESS START ATTACK";
  if (h.mode === "transfer") return !h.from ? "> NEXT: PICK THE COUNTRY TO TAKE SOLDIERS FROM" : !h.to ? "> NEXT: PICK THE COUNTRY TO RECEIVE THEM" : `> NEXT: PRESS TRANSFER ${h.amount}`;
  if (!c.attackBlocked) return "> NEXT: ATTACK, TRANSFER OR END TURN";
  if (!c.transferBlocked) return "> NEXT: TRANSFER OR END TURN";
  return "> NEXT: END TURN";
}

/** The newest event that has commentary text (from the server only), or null. */
export function latestCommentary(events: readonly BoardEvent[]): BoardEvent | null {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].commentary) return events[i];
  return null;
}

export interface Standing {
  player: PlayerView;
  countries: number;
  soldiers: number;
}

/** The final table from the real state: most countries first, then most soldiers. (Sums of the server's numbers, for display.) */
export function standingsOf(game: GameView): Standing[] {
  return game.players
    .map((player) => {
      const owned = game.countries.filter((c) => c.ownerId === player.id);
      return { player, countries: owned.length, soldiers: owned.reduce((n, c) => n + c.soldiers, 0) };
    })
    .sort((a, b) => b.countries - a.countries || b.soldiers - a.soldiers || a.player.id.localeCompare(b.player.id, "en", { numeric: true }));
}

// ---------------------------------------------------------------- bounds for the loops that call the server

/** Most `advance` calls one run may make (each plays up to 20 seconds of NPC turns). */
export const MAX_ADVANCE_CALLS = 30;
/** The delays before each of the commentary re-reads (the AI lines are written after the answer has been sent). */
export const COMMENTARY_DELAYS_MS = [1500, 3000, 6000, 12000] as const;
/** Milliseconds one event is shown at 1X; 2X and 4X divide it. */
export const PLAYBACK_MS = 900;
export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];
