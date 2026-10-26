import { Game } from "@/domain/Game";
import type { PlayerSetup } from "@/domain/Game";
import { MathRandomSource, type RandomSource } from "@/domain/random";
import { GameConflictError } from "@/domain/ports";
import type {
  CountryRecord,
  CountryRepository,
  EventRepository,
  GameRecord,
  GameRepository,
  GameResult,
  NewEvent,
} from "@/domain/ports";
import type { AuthenticatedUser } from "./AuthGuard";
import { assertCanPlay, AccessError } from "./assertCanPlay";
import { BadRequestError, GameLimitError, StaleRevisionError } from "./errors";
import { buildGameSummary, buildGameView, toPublicEvent } from "./gameView";
import type { GameSummary, GameView, PublicEvent } from "./gameView";
import { MAX_IN_PROGRESS_GAMES } from "./limits";
import type {
  CreateGameInput,
  EventsQueryInput,
  ListGamesInput,
  ReinforceInput,
  TransferInput,
} from "./moveSchemas";
import { TurnMechanics } from "./TurnMechanics";

// The game service: every use case of the game, one method each. It is the referee's office:
//   - the route has already proved who is calling (AuthGuard) and loaded the game; the service checks the owner rule
//     again, then the revision the browser sent, then applies the move through the domain rules, then saves the move
//     and its events in ONE all-or-nothing save made from the revision it loaded;
//   - nothing the browser sends is trusted: it sends intentions, and dice are rolled here, at the moment of the roll.

export interface GameServiceDeps {
  games: GameRepository;
  events: EventRepository;
  countries: CountryRepository;
  /** Chooses the other nine countries, the seats and the first player. Never stored. */
  random?: RandomSource;
  mechanics?: TurnMechanics;
}

/** What every move answers with. */
export interface MoveOutcome {
  game: GameView;
  /** The events this move added, in order. */
  events: PublicEvent[];
  revision: number;
}

export class GameService {
  private readonly games: GameRepository;
  private readonly events: EventRepository;
  private readonly countries: CountryRepository;
  private readonly random: RandomSource;
  protected readonly mechanics: TurnMechanics;

  constructor(deps: GameServiceDeps) {
    this.games = deps.games;
    this.events = deps.events;
    this.countries = deps.countries;
    this.random = deps.random ?? new MathRandomSource();
    this.mechanics = deps.mechanics ?? new TurnMechanics();
  }

  // ------------------------------------------------------------------ 5.1 create

  /** Starts a game for a signed-in user: their chosen country plus nine random others. */
  async createGame(user: AuthenticatedUser, input: CreateGameInput): Promise<MoveOutcome> {
    const running = await this.games.listForOwner(user.uid, { status: "in_progress", limit: MAX_IN_PROGRESS_GAMES });
    if (running.length >= MAX_IN_PROGRESS_GAMES) throw new GameLimitError(MAX_IN_PROGRESS_GAMES);

    const all = await this.countries.list();
    const chosen = all.find((c) => c.code === input.countryCode.toUpperCase());
    if (!chosen) throw new BadRequestError("We don't know that country. Pick one from the list.");
    const others = this.shuffle(all.filter((c) => c.code !== chosen.code));
    if (others.length < 9) throw new Error("There are not enough countries to start a game.");

    const seated = this.shuffle([chosen, ...others.slice(0, 9)]); // the human's seat is random too
    const setups: PlayerSetup[] = seated.map((country, seat) => ({
      id: `p${seat}`,
      name: country.code === chosen.code ? user.displayName : country.name,
      isHuman: country.code === chosen.code,
      country: { code: country.code, name: country.name, soldierValue: country.soldierValue },
    }));
    const game = Game.create(setups, this.random);

    const saved = await this.games.create({
      ownerUid: user.uid,
      ownerName: user.displayName,
      game,
      initialEvents: [this.gameCreatedEvent(game, seated), this.mechanics.turnStarted(game)],
    });
    return this.outcome(saved.record, game, saved.events.map(toPublicEvent));
  }

  // -------------------------------------------------------------- 5.2 reading

  /** The stored record, or null. Routes load the game with this, then run the owner rule on it. */
  find(gameId: string): Promise<GameRecord | null> {
    return this.games.find(gameId);
  }

  /** The signed-in user's games, with the filters of the "My games" screen. */
  async listGames(user: AuthenticatedUser, query: ListGamesInput): Promise<GameSummary[]> {
    const items = await this.games.listForOwner(user.uid, query.status ? { status: query.status } : {});
    const needle = query.search?.toLowerCase() ?? "";
    const matching = needle
      ? items.filter((g) => g.humanCountryName.toLowerCase().includes(needle) || g.countryNames.some((n) => n.includes(needle)))
      : items;
    const ordered = query.sort === "oldest" ? [...matching].reverse() : matching; // the store gives newest first
    return ordered.map(buildGameSummary);
  }

  /** Anyone may read a game by its link. */
  async getGame(gameId: string): Promise<GameView> {
    const record = await this.games.find(gameId);
    if (!record) throw new AccessError(404, "We couldn't find that game.");
    return buildGameView(record);
  }

  async listEvents(gameId: string, query: EventsQueryInput): Promise<{ events: PublicEvent[]; hasMore: boolean; nextAfterSeq: number }> {
    if (!(await this.games.find(gameId))) throw new AccessError(404, "We couldn't find that game.");
    const page = await this.events.listAfter(gameId, query.after, query.limit);
    return { events: page.events.map(toPublicEvent), hasMore: page.hasMore, nextAfterSeq: page.nextAfterSeq };
  }

  // ------------------------------------------------------------ 5.3 reinforce

  async reinforce(user: AuthenticatedUser, record: GameRecord, input: ReinforceInput): Promise<MoveOutcome> {
    const { game } = this.begin(user, record, input.revision);
    const events: NewEvent[] = [];
    for (const placement of input.placements) events.push(...this.mechanics.reinforce(game, placement.code, placement.count));
    return this.commit(record, game, events);
  }

  // -------------------------------------------------------------- 5.4 transfer

  async transfer(user: AuthenticatedUser, record: GameRecord, input: TransferInput): Promise<MoveOutcome> {
    const { game } = this.begin(user, record, input.revision);
    return this.commit(record, game, this.mechanics.transfer(game, input.from, input.to, input.count));
  }

  // ------------------------------------------------------------------ shared

  /** The checks every move starts with. Nothing is changed by them. */
  protected begin(user: AuthenticatedUser, record: GameRecord, revision: number): { game: Game } {
    assertCanPlay(user, record); // the route did this too; a service never relies on that alone
    if (revision !== record.revision) throw new StaleRevisionError(record.revision);
    return { game: Game.fromSnapshot(record.snapshot) };
  }

  /** Saves the move and its events in one step, from the revision this request loaded. */
  protected async commit(record: GameRecord, game: Game, events: NewEvent[]): Promise<MoveOutcome> {
    const result = game.isOver ? await this.resultFor(record, game, events) : undefined;
    try {
      const saved = await this.games.save({ gameId: record.id, expectedRevision: record.revision, game, newEvents: events, result });
      return this.outcome(saved.record, game, saved.events.map(toPublicEvent));
    } catch (error) {
      if (error instanceof GameConflictError) throw new StaleRevisionError(error.actualRevision);
      throw error;
    }
  }

  protected outcome(record: GameRecord, game: Game, events: PublicEvent[]): MoveOutcome {
    return { game: buildGameView(record, game), events, revision: record.revision };
  }

  /** The summary stored on a game that has just ended. */
  protected async resultFor(record: GameRecord, game: Game, newEvents: NewEvent[]): Promise<GameResult> {
    const human = record.humanPlayerId;
    const names: string[] = [];
    const note = (type: string, actorId: string | null, payload: Record<string, unknown>) => {
      if (type === "conquest" && actorId === human && typeof payload.defenderName === "string") names.push(payload.defenderName);
    };
    let after = 0;
    for (;;) {
      const page = await this.events.listAfter(record.id, after, 500);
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

  private gameCreatedEvent(game: Game, seated: CountryRecord[]): NewEvent {
    const flags = new Map(seated.map((c) => [c.code, c.flag]));
    return {
      type: "game_created",
      round: 1,
      actorId: null,
      payload: {
        firstPlayerId: game.firstPlayerId,
        players: game.players().map((p) => ({ id: p.id, name: p.name, isHuman: p.isHuman })),
        countries: game.countries().map((c) => ({
          code: c.code,
          name: c.name,
          ownerId: c.ownerId,
          soldiers: c.soldiers,
          soldierValue: c.soldierValue,
          flag: flags.get(c.code) ?? "",
        })),
      },
    };
  }

  /** Fisher-Yates with the injected random source (so tests can fix it). */
  private shuffle<T>(items: T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(this.random.next() * (i + 1)));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}

