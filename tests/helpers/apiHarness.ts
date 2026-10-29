import { InMemoryCountryRepository, InMemoryEventRepository, InMemoryGameRepository, InMemoryStore } from "@/data/memory";
import { RateLimiter } from "@/services/RateLimiter";
import type { RateLimitRepository } from "@/domain/ports";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { Game } from "@/domain/Game";
import { SeededRandomSource } from "@/domain/random";
import { TokenRejectedError, type TokenVerifier } from "@/lib/tokenVerifier";
import { AuthGuard } from "@/services/AuthGuard";
import { GameService } from "@/services/GameService";
import { PassiveNpcStrategy } from "@/domain/NpcStrategy";
import { NpcTurnService } from "@/services/NpcTurnService";
import { TurnMechanics } from "@/services/TurnMechanics";
import type { CommentaryHook } from "@/services/CommentaryHook";
import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import type { NpcStrategy } from "@/domain/NpcStrategy";
import type { GameRecord } from "@/domain/ports";
import { setups } from "./games";

// A whole API in memory, for tests: real route files, real GameService and AuthGuard, in-memory repositories and a fake
// token checker. A test file wires it in with:
//
//   vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);
//
// Three signed-in people exist: "owner", "other" and "third". Anyone else is a visitor (no token) or has a bad token.

export const PEOPLE = {
  owner: { token: "owner.token.sig", uid: "owner-uid", name: "Olive" },
  other: { token: "other.token.sig", uid: "other-uid", name: "Otto" },
  third: { token: "third.token.sig", uid: "third-uid", name: "Thea" },
} as const;

export interface Api {
  store: InMemoryStore;
  games: InMemoryGameRepository;
  events: InMemoryEventRepository;
  services: { game: GameService };
  guard: AuthGuard;
  limiter: RateLimiter;
}

const verifier: TokenVerifier = {
  async verify(token) {
    const person = Object.values(PEOPLE).find((p) => p.token === token);
    if (!person) throw new TokenRejectedError();
    return { uid: person.uid, name: person.name };
  },
};

export interface ApiOptions {
  /** Seeds the choice of the nine other countries, the seats and the first player. */
  seed?: number;
  /** Replaces the dice (to rig a battle). */
  dice?: DiceRoller;
  strategy?: NpcStrategy;
  /** Use the real NPC brain (built from each game's saved profile). Without it, the scripted do-nothing NPC plays, so older tests stay predictable. */
  realNpc?: boolean;
  now?: () => number;
  /** The clock the game list and the 10-game limit use to tell which games are abandoned (milliseconds). */
  gameNow?: () => number;
  budgetMs?: number;
  /** Plans the AI commentary (tests give one that collects the jobs). Left out: no commentary. */
  commentary?: CommentaryHook;
  /** Share a store with an earlier API, as if the server had restarted and the browser reopened. */
  store?: InMemoryStore;
}

/** By default the harness never limits (whole-game tests make hundreds of moves in a second); tests/rateLimit.test.ts swaps in a real counter. */
const openStore: RateLimitRepository = { hit: async () => ({ allowed: true, retryAfterMs: 0 }) };

export function buildApi(options: ApiOptions = {}): Api {
  const store = options.store ?? new InMemoryStore();
  const games = new InMemoryGameRepository(store, options.gameNow ? { clock: () => new Date(options.gameNow!()) } : {});
  const events = new InMemoryEventRepository(store);
  const countries = new InMemoryCountryRepository(loadCountryRecords());
  const mechanics = new TurnMechanics(new BattleEngine(options.dice ?? new DiceRoller(new SeededRandomSource(99))));
  const npc = new NpcTurnService({ games, events, mechanics, strategy: options.strategy ?? (options.realNpc ? undefined : new PassiveNpcStrategy()), now: options.now, budgetMs: options.budgetMs, commentary: options.commentary });
  const game = new GameService({ games, events, countries, random: new SeededRandomSource(options.seed ?? 1), mechanics, npc, commentary: options.commentary, now: options.gameNow });
  return { store, games, events, services: { game }, guard: new AuthGuard(verifier), limiter: new RateLimiter(openStore, options.now) };
}

/** The API the mocked compose module hands to the routes. Replace it (`setApi`) at the start of each test. */
export let api: Api = buildApi();
export function setApi(next: Api): void {
  api = next;
}
export const composeMock = {
  getGuard: () => api.guard,
  getServices: () => api.services,
  getLimiter: () => api.limiter,
};

// ----------------------------------------------------------------- calling routes the way a browser would

type Handler = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;

export interface CallOptions {
  as?: keyof typeof PEOPLE | "visitor" | string; // a person, "visitor" (no token), or a raw token string
  body?: unknown;
  rawBody?: string;
  query?: Record<string, string | number>;
  id?: string;
  method?: string;
}

// The answer is parsed JSON; tests look inside it freely, so it is loosely typed on purpose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function call(handler: Handler, options: CallOptions = {}): Promise<{ status: number; body: any; headers: Headers }> {
  const headers: Record<string, string> = {};
  const as = options.as ?? "owner";
  if (as !== "visitor") headers.authorization = `Bearer ${(PEOPLE as Record<string, { token: string }>)[as]?.token ?? as}`;
  const url = new URL("http://localhost/api/x");
  for (const [k, v] of Object.entries(options.query ?? {})) url.searchParams.set(k, String(v));
  const hasBody = options.body !== undefined || options.rawBody !== undefined;
  const response = await handler(
    new Request(url, { method: options.method ?? "POST", headers, body: hasBody ? (options.rawBody ?? JSON.stringify(options.body)) : undefined }),
    { params: Promise.resolve({ id: options.id ?? "missing" }) },
  );
  return { status: response.status, body: await response.json(), headers: response.headers };
}

// ------------------------------------------------------------------- making games to play with

/**
 * Stores a game the owner owns, in exactly the position given. (A new game must start with the human owning one
 * country, so the game is created in its starting position and then saved into the position wanted.)
 */
export async function storeGame(game: Game, ownerUid: string = PEOPLE.owner.uid, ownerName: string = PEOPLE.owner.name): Promise<GameRecord> {
  const created = await api.games.create({
    ownerUid,
    ownerName,
    game: Game.create(setups(), { next: () => 0.35 }),
    initialEvents: [{ type: "game_created", round: 1, actorId: null, payload: {} }],
  });
  const saved = await api.games.save({ gameId: created.record.id, expectedRevision: 1, game, newEvents: [] });
  return saved.record;
}

/** A seed for which the first game created for ZA starts with the human to move (so no NPC turns have been played). */
export async function humanFirstSeed(): Promise<number> {
  for (let seed = 1; seed < 500; seed++) {
    const trial = buildApi({ seed });
    const made = await trial.services.game.createGame({ uid: "probe", displayName: "Probe" }, { countryCode: "ZA" });
    if (made.game.isHumanTurn && made.revision === 1) return seed;
  }
  throw new Error("no seed found");
}
