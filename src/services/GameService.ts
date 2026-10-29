import { Game } from "@/domain/Game";
import type { PlayerSetup } from "@/domain/Game";
import { MathRandomSource, type RandomSource } from "@/domain/random";
import { GameConflictError } from "@/domain/ports";
import { GameRuleError } from "@/domain/errors";
import type {
  CountryRecord,
  CountryRepository,
  EventRepository,
  GameRecord,
  GameRepository,
  NewEvent,
} from "@/domain/ports";
import type { AuthenticatedUser } from "./AuthGuard";
import { assertCanPlay, assertOwner, AccessError } from "./assertCanPlay";
import { BadRequestError, GameLimitError, StaleRevisionError } from "./errors";
import { buildGameSummary, buildGameView, isAbandoned, toPublicEvent } from "./gameView";
import type { GameSummary, GameView, PublicEvent } from "./gameView";
import { MAX_IN_PROGRESS_GAMES } from "./limits";
import type {
  AttackStartInput,
  ConquestInput,
  CreateGameInput,
  EventsQueryInput,
  ListGamesInput,
  ReinforceInput,
  RevisionOnlyInput,
  TransferInput,
} from "./moveSchemas";
import { finishGame } from "./gameResult";
import { assignProfiles, DEFAULT_NPC_DIFFICULTY, type NpcSetup } from "@/domain/npcSettings";
import { NO_COMMENTARY, prepareSafely, type CommentaryHook } from "./CommentaryHook";
import { NpcTurnService } from "./NpcTurnService";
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
  /** Plays the NPCs' turns. Defaults to the real NPC strategy, built per NPC from the profile saved with the game. */
  npc?: NpcTurnService;
  /** Plans the AI commentary for each saved move. Left out: no commentary (older tests). */
  commentary?: CommentaryHook;
  /** The clock (milliseconds). Tests pass a fake one; it decides which games count as abandoned. */
  now?: () => number;
}

/** One country as the new-game screen shows it. The starting soldiers are the stored soldier value (worked out by `soldierValueFromPopulation`). */
export interface CountryChoice {
  code: string;
  name: string;
  continent: string;
  population: number;
  soldierValue: number;
}

/** What every move answers with. */
export interface MoveOutcome {
  game: GameView;
  /** The events this move added, in order. */
  events: PublicEvent[];
  revision: number;
  /** True when NPC turns are still waiting (the time budget ran out): call `advance` again. */
  moreNpcTurns: boolean;
}

export class GameService {
  private readonly games: GameRepository;
  private readonly events: EventRepository;
  private readonly countries: CountryRepository;
  private readonly random: RandomSource;
  protected readonly mechanics: TurnMechanics;
  private readonly npc: NpcTurnService;
  private readonly commentary: CommentaryHook;
  private readonly now: () => number;

  constructor(deps: GameServiceDeps) {
    this.games = deps.games;
    this.events = deps.events;
    this.countries = deps.countries;
    this.random = deps.random ?? new MathRandomSource();
    this.mechanics = deps.mechanics ?? new TurnMechanics();
    this.commentary = deps.commentary ?? NO_COMMENTARY;
    this.now = deps.now ?? Date.now;
    this.npc = deps.npc ?? new NpcTurnService({ games: deps.games, events: deps.events, mechanics: this.mechanics, commentary: this.commentary });
  }

  // ------------------------------------------------------------------ 5.1 create

  /** The countries a player may pick, for the new-game screen: public static data, A to Z by name. */
  async listCountries(): Promise<CountryChoice[]> {
    const all = await this.countries.list();
    return all
      .map((c) => ({ code: c.code, name: c.name, continent: c.continent, population: c.population, soldierValue: c.soldierValue }))
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
  }

  /** Starts a game for a signed-in user: their chosen country plus nine random others. */
  async createGame(user: AuthenticatedUser, input: CreateGameInput): Promise<MoveOutcome> {
    // Abandoned games (no move for 30 days) do not count. All of the person's in-progress games are looked at, not just
    // the newest ten, so old abandoned ones cannot hide newer active ones.
    const now = this.now();
    const running = (await this.games.listForOwner(user.uid, { status: "in_progress" })).filter((g) => !isAbandoned(g, now));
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
    const npc: NpcSetup = {
      difficulty: input.difficulty ?? DEFAULT_NPC_DIFFICULTY,
      profiles: assignProfiles(setups.filter((x) => !x.isHuman).map((x) => x.id), this.random),
    };

    const saved = await this.games.create({
      ownerUid: user.uid,
      ownerName: user.displayName,
      game,
      npc,
      initialEvents: [this.gameCreatedEvent(game, seated), this.mechanics.turnStarted(game)],
    });
    const created = this.outcome(saved.record, game, saved.events.map(toPublicEvent));
    return game.currentPlayerId === saved.record.humanPlayerId ? created : this.withNpcTurns(created, saved.record);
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
    const now = this.now();
    return ordered.map((g) => buildGameSummary(g, now));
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

  // ---------------------------------------------------------------- 5.5 attack

  /** Starts the turn's one attack. All reinforcements must be placed first (assumption A7). */
  async startAttack(user: AuthenticatedUser, record: GameRecord, input: AttackStartInput): Promise<MoveOutcome> {
    const { game } = this.begin(user, record, input.revision);
    this.requireAllPlaced(game, "attacking");
    return this.commit(record, game, this.mechanics.startAttack(game, input.from, input.to));
  }

  /** Rolls ONE round of the attack in progress. The dice are rolled here, now, and only the result is stored. */
  async roll(user: AuthenticatedUser, record: GameRecord, input: RevisionOnlyInput): Promise<MoveOutcome> {
    const { game } = this.begin(user, record, input.revision);
    return this.commit(record, game, this.mechanics.roll(game).events);
  }

  /** Stops the attack. Stopping ends the turn (the brief), so the NPCs then play. */
  async stopAttack(user: AuthenticatedUser, record: GameRecord, input: RevisionOnlyInput): Promise<MoveOutcome> {
    const { game } = this.begin(user, record, input.revision);
    const events = [...this.mechanics.stopAttack(game), ...this.mechanics.endTurn(game)];
    return this.commitThenNpcs(record, game, events);
  }

  // -------------------------------------------------------------- 5.6 conquest

  /** Settles a conquest: the bonus is placed automatically; the player may move extra soldiers in. */
  async conquer(user: AuthenticatedUser, record: GameRecord, input: ConquestInput): Promise<MoveOutcome> {
    const { game } = this.begin(user, record, input.revision);
    return this.commit(record, game, this.mechanics.conquer(game, input.extraSoldiers));
  }

  // ------------------------------------------------------------------ 5.7 skip

  /** Ends the turn without (further) attacking. All reinforcements must be placed first (assumption A7). */
  async skip(user: AuthenticatedUser, record: GameRecord, input: RevisionOnlyInput): Promise<MoveOutcome> {
    const { game } = this.begin(user, record, input.revision);
    if (game.activeAttack && !game.pendingConquest) throw new GameRuleError("An attack is in progress. Keep rolling, or stop it to end your turn.");
    this.requireAllPlaced(game, "ending your turn");
    return this.commitThenNpcs(record, game, this.mechanics.endTurn(game));
  }

  // ------------------------------------------------------------------ resign

  /**
   * The owner gives the game up. Owner only, on any turn (so an abandoned attack or a game left in the middle of NPC turns
   * can be ended), revision-checked. The game ends as a loss with no winner; it no longer counts toward the limit of games in progress.
   */
  async resign(user: AuthenticatedUser, record: GameRecord, input: RevisionOnlyInput): Promise<MoveOutcome> {
    assertOwner(user, record);
    if (record.status !== "in_progress") throw new AccessError(409, "This game is finished.");
    if (input.revision !== record.revision) throw new StaleRevisionError(record.revision);
    const game = Game.fromSnapshot(record.snapshot);
    return this.commit(record, game, this.mechanics.resign(game));
  }

  // --------------------------------------------------------------- 5.8 advance

  /**
   * Plays any NPC turns that are waiting. Owner only, but allowed during NPC turns (so it has no "your turn" check).
   * Does nothing when it is the human's turn or the game is over, and is safe to call twice: this is how an
   * interrupted NPC chain resumes.
   */
  async advance(user: AuthenticatedUser, record: GameRecord): Promise<MoveOutcome> {
    assertOwner(user, record);
    const game = Game.fromSnapshot(record.snapshot);
    const base = this.outcome(record, game, []);
    if (game.isOver || game.currentPlayerId === record.humanPlayerId) return base;
    return this.withNpcTurns(base, record);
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
    const ending = game.isOver ? await finishGame(this.events, record, game, events) : undefined;
    const result = ending?.result;
    events = ending?.events ?? events; // a finished game's game_over event carries its story (the summary is written from it)
    const commentary = prepareSafely(this.commentary, record, game, events);
    try {
      const saved = await this.games.save({
        gameId: record.id,
        expectedRevision: record.revision,
        game,
        newEvents: events,
        result,
        aiCommentaryCalls: commentary.aiCalls,
      });
      commentary.schedule(saved.events); // after the save only: a refused move gets no commentary
      return this.outcome(saved.record, game, saved.events.map(toPublicEvent));
    } catch (error) {
      if (error instanceof GameConflictError) throw new StaleRevisionError(error.actualRevision);
      throw error;
    }
  }

  /** Saves the human's move (which ended their turn), then lets the NPCs play. */
  protected async commitThenNpcs(record: GameRecord, game: Game, events: NewEvent[]): Promise<MoveOutcome> {
    const saved = await this.commit(record, game, events);
    if (saved.game.status !== "in_progress" || saved.game.isHumanTurn) return saved;
    const latest = await this.games.find(record.id);
    return latest ? this.withNpcTurns(saved, latest) : saved;
  }

  /** Adds the NPC turns that follow `done` (a record that was just saved) to the answer. */
  protected async withNpcTurns(done: MoveOutcome, from: GameRecord): Promise<MoveOutcome> {
    const run = await this.npc.run(from);
    return {
      game: buildGameView(run.record, run.game),
      events: [...done.events, ...run.events.map(toPublicEvent)],
      revision: run.record.revision,
      moreNpcTurns: run.more,
    };
  }

  /** Assumption A7: reinforcements are placed before attacking or ending the turn, so none are lost by accident. */
  private requireAllPlaced(game: Game, doing: string): void {
    const left = game.pendingReinforcements;
    if (left > 0) throw new GameRuleError(`Place your ${left} reinforcement${left === 1 ? "" : "s"} before ${doing}.`);
  }

  protected outcome(record: GameRecord, game: Game, events: PublicEvent[]): MoveOutcome {
    return { game: buildGameView(record, game), events, revision: record.revision, moreNpcTurns: false };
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

