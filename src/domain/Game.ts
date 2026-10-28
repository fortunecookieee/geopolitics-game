import { Country, type CountryData, type CountryView } from "./Country";
import { GameRuleError } from "./errors";
import { Player, type PlayerData, type PlayerView } from "./Player";
import { MathRandomSource, type RandomSource } from "./random";
import { ReinforcementCalculator } from "./ReinforcementCalculator";
import { bad, isRecord, readInt, readList, readString } from "./validation";

export type { CountryView } from "./Country";
export type { PlayerView } from "./Player";

export const PLAYER_COUNT = 10;
const SNAPSHOT_VERSION = 1;

export type GameStatus = "in_progress" | "won" | "lost";

export interface CountrySetup {
  code: string;
  name: string;
  soldierValue: number;
}

export interface PlayerSetup {
  id: string;
  name: string;
  isHuman: boolean;
  country: CountrySetup;
}

/** The attack being fought right now: which country is attacking which. */
export interface AttackPair {
  attackerCode: string;
  defenderCode: string;
}

export interface ConquestResult {
  /** Soldiers placed in the conquered country automatically. */
  bonusSoldiers: number;
  /** Extra soldiers the player moved in from the attacking country. */
  extraMoved: number;
  /** Set when this conquest took the previous owner's last country. */
  eliminatedPlayerId: string | null;
  status: GameStatus;
}

/** Plain data form of a game: safe to store in Firestore or send as JSON. */
export interface GameSnapshot {
  version: number;
  /** Players in table (seat) order. */
  players: PlayerData[];
  countries: CountryData[];
  firstSeat: number;
  currentSeat: number;
  round: number;
  /** Reinforcements the current player still has to place. */
  pendingReinforcements: number;
  hasAttackedThisTurn: boolean;
  /** The attack in progress, if any. Cleared when it ends by conquest, failure or a stop. */
  activeAttack: AttackPair | null;
  status: GameStatus;
  winnerId: string | null;
  /** Present (true) only when the human resigned. Older snapshots do not have it. */
  resigned?: boolean;
}

/** A game's state once checked and turned into `Player` and `Country` objects. */
interface GameState {
  players: Player[];
  countries: Country[];
  firstSeat: number;
  currentSeat: number;
  round: number;
  pendingReinforcements: number;
  hasAttackedThisTurn: boolean;
  activeAttack: AttackPair | null;
  status: GameStatus;
  winnerId: string | null;
  resigned: boolean;
}

/**
 * One match of the game: the table of `Player`s, the board of `Country`s, and whose turn it is.
 * All state is private and changes only through the methods below, each of which refuses moves
 * that break the rules. Each `Player` and `Country` guards its own data; `Game` decides who may
 * do what and when. No database, UI or network code lives here.
 */
export class Game {
  private readonly seats: Player[];
  private readonly countryByCode: Map<string, Country>;
  private readonly firstSeat: number;
  private currentSeat: number;
  private roundNumber: number;
  private allowance: number;
  private attackedThisTurn: boolean;
  private activeAttackPair: AttackPair | null;
  private outcome: GameStatus;
  private winner: string | null;
  private resignedFlag: boolean;

  private constructor(data: GameState) {
    this.seats = data.players;
    this.countryByCode = new Map(data.countries.map((c) => [c.code, c]));
    this.firstSeat = data.firstSeat;
    this.currentSeat = data.currentSeat;
    this.roundNumber = data.round;
    this.allowance = data.pendingReinforcements;
    this.attackedThisTurn = data.hasAttackedThisTurn;
    this.activeAttackPair = data.activeAttack ? { ...data.activeAttack } : null;
    this.outcome = data.status;
    this.winner = data.winnerId;
    this.resignedFlag = data.resigned;
    // Elimination follows from owning nothing, so it is not part of the saved data.
    for (const player of this.seats) if (this.countOwnedBy(player.id) === 0) player.eliminate();
  }

  // ---------------------------------------------------------------- setup

  /**
   * Starts a new game: each player owns their one country with its soldier
   * value as soldiers. The first player comes from `random`, so tests can fix it.
   */
  static create(setups: PlayerSetup[], random: RandomSource = new MathRandomSource()): Game {
    if (setups.length !== PLAYER_COUNT) {
      throw new GameRuleError(`A game needs exactly ${PLAYER_COUNT} players, got ${setups.length}`);
    }
    const humans = setups.filter((s) => s.isHuman).length;
    if (humans !== 1) {
      throw new GameRuleError(`A game needs exactly 1 human player, got ${humans}`);
    }
    const firstSeat = Math.min(PLAYER_COUNT - 1, Math.floor(random.next() * PLAYER_COUNT));
    const snapshot: GameSnapshot = {
      version: SNAPSHOT_VERSION,
      players: setups.map(({ id, name, isHuman }) => ({ id, name, isHuman })),
      countries: setups.map(({ id, country }) => ({
        code: country.code,
        name: country.name,
        soldierValue: country.soldierValue,
        ownerId: id,
        soldiers: country.soldierValue,
      })),
      firstSeat,
      currentSeat: firstSeat,
      round: 1,
      pendingReinforcements: ReinforcementCalculator.reinforcements(1, 1),
      hasAttackedThisTurn: false,
      activeAttack: null,
      status: "in_progress",
      winnerId: null,
    };
    return new Game(parseSnapshot(snapshot));
  }

  // ------------------------------------------------------- save and load

  /** A copy of the whole game as plain data. */
  snapshot(): GameSnapshot {
    return {
      version: SNAPSHOT_VERSION,
      players: this.seats.map((p) => p.toData()),
      countries: [...this.countryByCode.values()].map((c) => c.toData()),
      firstSeat: this.firstSeat,
      currentSeat: this.currentSeat,
      round: this.roundNumber,
      pendingReinforcements: this.allowance,
      hasAttackedThisTurn: this.attackedThisTurn,
      activeAttack: this.activeAttackPair ? { ...this.activeAttackPair } : null,
      status: this.outcome,
      winnerId: this.winner,
      ...(this.resignedFlag ? { resigned: true } : {}),
    };
  }

  /** Rebuilds a game from stored data, refusing anything malformed or inconsistent. */
  static fromSnapshot(raw: unknown): Game {
    return new Game(parseSnapshot(raw));
  }

  // --------------------------------------------------------------- reading

  get round(): number {
    return this.roundNumber;
  }

  get status(): GameStatus {
    return this.outcome;
  }

  get isOver(): boolean {
    return this.outcome !== "in_progress";
  }

  /** True when the human gave the game up (the game is then lost, with no winner). */
  get resigned(): boolean {
    return this.resignedFlag;
  }

  /** The player who owns every country, if there is one. */
  get winnerId(): string | null {
    return this.winner;
  }

  get currentPlayerId(): string {
    return this.seats[this.currentSeat].id;
  }

  get firstPlayerId(): string {
    return this.seats[this.firstSeat].id;
  }

  /** Reinforcements the current player still has to place this turn. */
  get pendingReinforcements(): number {
    return this.allowance;
  }

  get hasAttackedThisTurn(): boolean {
    return this.attackedThisTurn;
  }

  /** The attack in progress (including one whose defender is on 0 and awaits conquest), or null. */
  get activeAttack(): AttackPair | null {
    return this.activeAttackPair ? { ...this.activeAttackPair } : null;
  }

  /** The attack whose defender has been beaten down to 0 and now needs `resolveConquest`, or null. */
  get pendingConquest(): AttackPair | null {
    const attack = this.activeAttackPair;
    if (!attack || !this.requireCountry(attack.defenderCode).isDefeated) return null;
    return { ...attack };
  }

  players(): PlayerView[] {
    return this.seats.map((p) => this.playerView(p));
  }

  getPlayer(playerId: string): PlayerView {
    return this.playerView(this.requirePlayer(playerId));
  }

  countries(): CountryView[] {
    return [...this.countryByCode.values()].map((c) => c.toView());
  }

  getCountry(code: string): CountryView {
    return this.requireCountry(code).toView();
  }

  countriesOwnedBy(playerId: string): CountryView[] {
    return this.countries().filter((c) => c.ownerId === playerId);
  }

  // ----------------------------------------------------- turn: reinforce

  /** Adds part of the current player's reinforcement allowance to one of their countries. */
  placeReinforcement(code: string, count: number): void {
    this.requireInProgress();
    requirePositiveInt(count, "Reinforcement count");
    if (count > this.allowance) {
      throw new GameRuleError(`Only ${this.allowance} reinforcements left to place, tried ${count}`);
    }
    this.requireOwnedByCurrent(code).addSoldiers(count);
    this.allowance -= count;
  }

  // ------------------------------------------------------ turn: transfer

  /** Moves soldiers between two of the current player's countries; the source keeps at least 1. */
  transferSoldiers(fromCode: string, toCode: string, count: number): void {
    this.requireInProgress();
    requirePositiveInt(count, "Transfer count");
    if (this.activeAttackPair) {
      throw new GameRuleError("Cannot transfer soldiers while an attack is in progress");
    }
    if (fromCode === toCode) throw new GameRuleError("Cannot transfer soldiers to the same country");
    const from = this.requireOwnedByCurrent(fromCode);
    const to = this.requireOwnedByCurrent(toCode);
    from.sendSoldiersTo(to, count);
  }

  // -------------------------------------------------------- turn: attack

  /** Starts the turn's one attack. Rolling is the caller's job; this records that it began. */
  beginAttack(attackerCode: string, defenderCode: string): void {
    this.requireInProgress();
    if (this.attackedThisTurn) throw new GameRuleError("Only one attack is allowed per turn");
    const attacker = this.requireOwnedByCurrent(attackerCode);
    const defender = this.requireEnemy(defenderCode);
    if (attacker.soldiers < 2) {
      throw new GameRuleError(`${attacker.name} needs at least 2 soldiers to attack`);
    }
    if (defender.soldiers < 1) throw new GameRuleError(`${defender.name} has no soldiers left to attack`);
    this.attackedThisTurn = true;
    this.activeAttackPair = { attackerCode, defenderCode };
  }

  /**
   * Applies one dice round's losses. The attacker is never left below 1 soldier;
   * the defender may reach 0, which must then be settled with `resolveConquest`.
   */
  applyBattleRound(
    attackerCode: string,
    defenderCode: string,
    attackerLosses: number,
    defenderLosses: number,
  ): void {
    this.requireInProgress();
    this.requireActiveAttack(attackerCode, defenderCode);
    requireNonNegativeInt(attackerLosses, "Attacker losses");
    requireNonNegativeInt(defenderLosses, "Defender losses");
    const attacker = this.requireOwnedByCurrent(attackerCode);
    const defender = this.requireEnemy(defenderCode);
    if (attacker.soldiers < 2) throw new GameRuleError(`${attacker.name} needs at least 2 soldiers to roll`);
    if (defender.soldiers < 1) throw new GameRuleError(`${defender.name} has no soldiers left to fight`);
    attacker.assertCanLose(attackerLosses, "attacker");
    defender.assertCanLose(defenderLosses, "defender");
    attacker.lose(attackerLosses, "attacker");
    defender.lose(defenderLosses, "defender");
    // Attacker down to 1 while the defender still stands: the attack has failed and is over.
    if (attacker.soldiers === 1 && defender.soldiers > 0) this.activeAttackPair = null;
  }

  /**
   * Ends the attack in progress without conquering. Stopping an attack ends the turn
   * (brief), so the caller then calls `endTurn`. Not allowed while a conquest is pending.
   */
  stopAttack(): void {
    this.requireInProgress();
    if (!this.activeAttackPair) throw new GameRuleError("No attack is in progress");
    if (this.pendingConquest) throw new GameRuleError("The defeated country must be conquered first");
    this.activeAttackPair = null;
  }

  /**
   * CONQUEST RULE (assumption A2, from the brief's wording). Change it here only.
   *
   * Once the defender is on 0 soldiers: ownership moves to the attacker, and the
   * bonus max(2, floor(starting soldier value / 2)) is placed in the conquered
   * country automatically. The player may then move `extraSoldiers` from the
   * attacking country into it; the attacker must keep at least 1, so the
   * conquered country always ends with at least the bonus. It cannot attack
   * until the player's next turn, because only one attack is allowed per turn.
   */
  resolveConquest(attackerCode: string, defenderCode: string, extraSoldiers = 0): ConquestResult {
    this.requireInProgress();
    this.requireActiveAttack(attackerCode, defenderCode);
    requireNonNegativeInt(extraSoldiers, "Extra soldiers");
    const attacker = this.requireOwnedByCurrent(attackerCode);
    const conquered = this.requireEnemy(defenderCode);
    conquered.assertDefeated();
    if (extraSoldiers > attacker.movableSoldiers) {
      throw new GameRuleError(
        `Cannot move ${extraSoldiers} extra soldiers out of ${attacker.name}: it must keep at least 1 ` +
          `(at most ${attacker.movableSoldiers} can move)`,
      );
    }

    const previousOwnerId = conquered.ownerId;
    const bonusSoldiers = ReinforcementCalculator.conquestBonus(conquered.soldierValue);
    conquered.conquer(attacker.ownerId, bonusSoldiers);
    if (extraSoldiers > 0) attacker.sendSoldiersTo(conquered, extraSoldiers);

    this.activeAttackPair = null;
    const eliminated = this.countOwnedBy(previousOwnerId) === 0;
    if (eliminated) this.requirePlayer(previousOwnerId).eliminate();
    this.refreshOutcome();
    return {
      bonusSoldiers,
      extraMoved: extraSoldiers,
      eliminatedPlayerId: eliminated ? previousOwnerId : null,
      status: this.outcome,
    };
  }

  // ----------------------------------------------------------- resigning

  /**
   * The human gives the game up: the game is lost, nobody has won, and any attack in progress is dropped. Allowed on any
   * turn, but not while a defeated country is waiting to be conquered (settle that first), and never after the game is over.
   * No other rule changes.
   */
  resign(): void {
    if (this.isOver) throw new GameRuleError("The game is already over");
    if (this.pendingConquest) throw new GameRuleError("Settle the conquest before resigning");
    this.activeAttackPair = null;
    this.outcome = "lost";
    this.winner = null;
    this.resignedFlag = true;
  }

  // ----------------------------------------------------------- turn: end

  /**
   * Ends the current turn (also used to skip). Play passes to the next player who is
   * still in the game. The round number goes up each time play reaches the first
   * player's seat again, whether or not that player is still alive.
   * The new current player's reinforcement allowance is worked out here.
   */
  endTurn(): void {
    this.requireInProgress();
    const waiting = this.findAwaitingConquest();
    if (waiting) {
      throw new GameRuleError(`${waiting.name} has been defeated and must be conquered before the turn ends`);
    }
    do {
      this.currentSeat = (this.currentSeat + 1) % this.seats.length;
      if (this.currentSeat === this.firstSeat) this.roundNumber += 1;
    } while (this.seats[this.currentSeat].isEliminated);

    this.attackedThisTurn = false;
    this.activeAttackPair = null;
    this.allowance = ReinforcementCalculator.reinforcements(
      this.roundNumber,
      this.countOwnedBy(this.currentPlayerId),
    );
  }

  // -------------------------------------------------------------- helpers

  private playerView(p: Player): PlayerView {
    return p.toView(this.countOwnedBy(p.id));
  }

  private requirePlayer(playerId: string): Player {
    const player = this.seats.find((p) => p.id === playerId);
    if (!player) throw new GameRuleError(`Unknown player "${playerId}"`);
    return player;
  }

  private requireCountry(code: string): Country {
    const country = this.countryByCode.get(code);
    if (!country) throw new GameRuleError(`Unknown country "${code}"`);
    return country;
  }

  private requireOwnedByCurrent(code: string): Country {
    const country = this.requireCountry(code);
    if (country.ownerId !== this.currentPlayerId) {
      throw new GameRuleError(`${country.name} does not belong to the current player`);
    }
    return country;
  }

  private requireEnemy(code: string): Country {
    const country = this.requireCountry(code);
    if (country.ownerId === this.currentPlayerId) {
      throw new GameRuleError(`${country.name} already belongs to the current player`);
    }
    return country;
  }

  private requireActiveAttack(attackerCode: string, defenderCode: string): void {
    const attack = this.activeAttackPair;
    if (!attack) throw new GameRuleError("No attack is in progress");
    if (attack.attackerCode !== attackerCode || attack.defenderCode !== defenderCode) {
      throw new GameRuleError("That is not the attack in progress");
    }
  }

  private requireInProgress(): void {
    if (this.isOver) throw new GameRuleError("The game is over");
  }

  private countOwnedBy(playerId: string): number {
    let count = 0;
    for (const c of this.countryByCode.values()) if (c.ownerId === playerId) count += 1;
    return count;
  }

  /** A defeated country (0 soldiers) whose conquest has not yet been settled. */
  private findAwaitingConquest(): Country | undefined {
    return [...this.countryByCode.values()].find((c) => c.isDefeated);
  }

  private refreshOutcome(): void {
    const result = computeOutcome(this.seats, [...this.countryByCode.values()]);
    this.outcome = result.status;
    this.winner = result.winnerId;
  }
}

// ---------------------------------------------------- shared small checks

function requirePositiveInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new GameRuleError(`${label} must be a whole number of at least 1, got ${value}`);
  }
}

function requireNonNegativeInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new GameRuleError(`${label} must be a whole number of at least 0, got ${value}`);
  }
}

/**
 * Lost: the human owns nothing (assumption A3). Won: the human owns every country.
 * `winnerId` is whoever owns every country, if anyone does.
 */
function computeOutcome(
  players: Player[],
  countries: Country[],
): { status: GameStatus; winnerId: string | null } {
  const owners = new Set(countries.map((c) => c.ownerId));
  const winnerId = owners.size === 1 ? [...owners][0] : null;
  const human = players.find((p) => p.isHuman);
  if (!human || !owners.has(human.id)) return { status: "lost", winnerId };
  return { status: winnerId === human.id ? "won" : "in_progress", winnerId };
}

// ------------------------------------------------- snapshot validation

function parseSnapshot(raw: unknown): GameState {
  if (!isRecord(raw)) bad("expected an object");
  if (raw.version !== SNAPSHOT_VERSION) bad(`unsupported version ${String(raw.version)}`);

  const players = readList(raw.players, "players", PLAYER_COUNT).map((p, i) => Player.fromData(p, `players[${i}]`));
  if (new Set(players.map((p) => p.id)).size !== players.length) bad("player ids must be unique");
  if (players.filter((p) => p.isHuman).length !== 1) bad("there must be exactly 1 human player");

  const playerIds = new Set(players.map((p) => p.id));
  const countries = readList(raw.countries, "countries", PLAYER_COUNT).map((c, i) => {
    const country = Country.fromData(c, `countries[${i}]`);
    if (!playerIds.has(country.ownerId)) bad(`countries[${i}] is owned by unknown player "${country.ownerId}"`);
    return country;
  });
  if (new Set(countries.map((c) => c.code)).size !== countries.length) bad("country codes must be unique");

  const firstSeat = readInt(raw.firstSeat, "firstSeat", 0, PLAYER_COUNT - 1);
  const currentSeat = readInt(raw.currentSeat, "currentSeat", 0, PLAYER_COUNT - 1);
  const round = readInt(raw.round, "round", 1);
  const pendingReinforcements = readInt(raw.pendingReinforcements, "pendingReinforcements", 0);
  if (typeof raw.hasAttackedThisTurn !== "boolean") bad("hasAttackedThisTurn must be true or false");
  if (raw.status !== "in_progress" && raw.status !== "won" && raw.status !== "lost") bad("status is not recognised");
  const winnerId = raw.winnerId === null ? null : readString(raw.winnerId, "winnerId");

  if (raw.resigned !== undefined && typeof raw.resigned !== "boolean") bad("resigned must be true or false");
  const resigned = raw.resigned === true;
  if (resigned) {
    // A resigned game is lost with nobody the winner, whatever the countries say.
    if (raw.status !== "lost") bad("a resigned game must be lost");
    if (winnerId !== null) bad("a resigned game has no winner");
  } else {
    const expected = computeOutcome(players, countries);
    if (raw.status !== expected.status) bad(`status "${raw.status}" does not match the countries (expected "${expected.status}")`);
    if (winnerId !== expected.winnerId) bad("winnerId does not match the countries");
  }

  const activeAttack = parseActiveAttack(
    raw.activeAttack,
    countries,
    players[currentSeat].id,
    raw.hasAttackedThisTurn,
    raw.status,
  );

  const defeated = countries.filter((c) => c.isDefeated);
  if (defeated.length > 1) bad("only one country can be awaiting conquest at a time");
  if (defeated.length === 1) {
    if (raw.status !== "in_progress") bad("a finished game cannot have a country awaiting conquest");
    if (!activeAttack || activeAttack.defenderCode !== defeated[0].code) {
      bad(`${defeated[0].name} has 0 soldiers but no attack is in progress on it`);
    }
    if (defeated[0].ownerId === players[currentSeat].id) bad("the current player cannot own the defeated country");
  }
  if (raw.status === "in_progress" && !countries.some((c) => c.ownerId === players[currentSeat].id)) {
    bad("the current player has no countries");
  }

  return {
    players,
    countries,
    firstSeat,
    currentSeat,
    round,
    pendingReinforcements,
    hasAttackedThisTurn: raw.hasAttackedThisTurn,
    activeAttack,
    status: raw.status,
    winnerId,
    resigned,
  };
}

function parseActiveAttack(
  value: unknown,
  countries: Country[],
  currentPlayerId: string,
  hasAttackedThisTurn: boolean,
  status: GameStatus,
): AttackPair | null {
  if (value === null) return null;
  if (!isRecord(value)) bad("activeAttack must be null or an attack");
  const attackerCode = readString(value.attackerCode, "activeAttack.attackerCode");
  const defenderCode = readString(value.defenderCode, "activeAttack.defenderCode");
  const attacker = countries.find((c) => c.code === attackerCode);
  const defender = countries.find((c) => c.code === defenderCode);
  if (!attacker || !defender) bad("activeAttack names an unknown country");
  if (status !== "in_progress") bad("a finished game cannot have an attack in progress");
  if (!hasAttackedThisTurn) bad("an attack is in progress but none was started this turn");
  if (attacker.ownerId !== currentPlayerId) bad("the attacking country does not belong to the current player");
  if (defender.ownerId === currentPlayerId) bad("the defending country belongs to the current player");
  return { attackerCode, defenderCode };
}
