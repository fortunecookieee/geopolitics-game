import type { CountryRecord, CountryRepository, EventRepository, GameRepository } from "@/domain/ports";

/** A clock the tests move by hand, so created/updated times are exact. */
export class ManualClock {
  private ms: number;

  constructor(start: string = "2026-11-01T10:00:00.000Z") {
    this.ms = Date.parse(start);
  }

  /** Pass this as the repositories' clock. */
  readonly now = (): Date => new Date(this.ms);

  set(time: string | Date): void {
    this.ms = typeof time === "string" ? Date.parse(time) : time.getTime();
  }

  advance(ms: number): void {
    this.ms += ms;
  }
}

/**
 * Everything the contract suite needs from one repository version. The in-memory fakes and the Firestore
 * classes each provide a harness, and the very same tests run against both.
 */
export interface RepositoryHarness {
  games: GameRepository;
  events: EventRepository;
  countries: CountryRepository;
  clock: ManualClock;
  /** Puts the country list into the database (the real seed script does this in task 3.4). */
  seedCountries(records: CountryRecord[]): Promise<void>;
  /** Test hook: writes a stray event straight into the database, to provoke a collision. */
  plantStrayEvent(gameId: string, seq: number): Promise<void>;
  /** Test hook: damages the stored snapshot of a game. */
  corruptSnapshot(gameId: string): Promise<void>;
  /** Test hook: the raw ids of a game's stored events, sorted. */
  rawEventIds(gameId: string): Promise<string[]>;
  dispose(): Promise<void>;
}
