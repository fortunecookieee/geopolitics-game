import { GameRuleError } from "./errors";
import { MAX_SOLDIER_VALUE } from "./soldierValue";
import { bad, isRecord, readInt, readString } from "./validation";

/** Plain data form of a country, as saved in a game snapshot. */
export interface CountryData {
  code: string;
  name: string;
  /** Population-based starting value (1 to 9). Never changes. */
  soldierValue: number;
  ownerId: string;
  /** Soldiers there now. */
  soldiers: number;
}

/** A read-only copy of a country, safe to hand to the outside world. */
export interface CountryView {
  readonly code: string;
  readonly name: string;
  readonly soldierValue: number;
  readonly ownerId: string;
  readonly soldiers: number;
}

/** Which side of a battle a country is on. They have different floors for soldiers. */
export type BattleRole = "attacker" | "defender";

/**
 * One country on the board. It owns its data and the small rules about its own soldiers:
 * - a country never has fewer than 1 soldier, except a defender beaten to 0 while it waits to be conquered;
 * - an attacker must keep at least 1 soldier behind;
 * - soldiers can only leave a country down to a minimum of 1.
 * Which country may do what (turns, ownership of the move) is decided by `Game`.
 */
export class Country {
  private readonly state: CountryData;

  private constructor(state: CountryData) {
    this.state = state;
  }

  /** Builds a country from trusted-shape data, checking every field. */
  static create(data: CountryData): Country {
    return Country.read(data, "country");
  }

  /** Builds a country from stored data of unknown shape. `label` names it in error messages. */
  static fromData(raw: unknown, label: string): Country {
    return Country.read(raw, label);
  }

  private static read(raw: unknown, label: string): Country {
    if (!isRecord(raw)) bad(`${label} must be an object`);
    return new Country({
      code: readString(raw.code, `${label}.code`),
      name: readString(raw.name, `${label}.name`),
      soldierValue: readInt(raw.soldierValue, `${label}.soldierValue`, 1, MAX_SOLDIER_VALUE),
      ownerId: readString(raw.ownerId, `${label}.ownerId`),
      soldiers: readInt(raw.soldiers, `${label}.soldiers`, 0),
    });
  }

  // --------------------------------------------------------------- reading

  get code(): string {
    return this.state.code;
  }

  get name(): string {
    return this.state.name;
  }

  get soldierValue(): number {
    return this.state.soldierValue;
  }

  get ownerId(): string {
    return this.state.ownerId;
  }

  get soldiers(): number {
    return this.state.soldiers;
  }

  /** True for a defender beaten down to 0 soldiers, waiting to be conquered. */
  get isDefeated(): boolean {
    return this.state.soldiers === 0;
  }

  /** How many soldiers could leave this country and still leave 1 behind. */
  get movableSoldiers(): number {
    return Math.max(0, this.state.soldiers - 1);
  }

  isOwnedBy(playerId: string): boolean {
    return this.state.ownerId === playerId;
  }

  // -------------------------------------------------------------- changing

  /** Adds soldiers (reinforcements). */
  addSoldiers(count: number): void {
    if (!Number.isInteger(count) || count < 1) {
      throw new GameRuleError(`${this.name}: soldiers to add must be a whole number of at least 1, got ${count}`);
    }
    this.state.soldiers += count;
  }

  /** Moves soldiers to another country, leaving at least 1 here. */
  sendSoldiersTo(target: Country, count: number): void {
    if (!Number.isInteger(count) || count < 1) {
      throw new GameRuleError(`${this.name}: soldiers to move must be a whole number of at least 1, got ${count}`);
    }
    if (count > this.movableSoldiers) {
      throw new GameRuleError(
        `Cannot move ${count} soldiers out of ${this.name}: it must keep at least 1 (at most ${this.movableSoldiers} can move)`,
      );
    }
    this.state.soldiers -= count;
    target.state.soldiers += count;
  }

  /** Throws unless this country could lose `count` soldiers in a battle on the given side. */
  assertCanLose(count: number, role: BattleRole): void {
    if (!Number.isInteger(count) || count < 0) {
      throw new GameRuleError(`${this.name}: losses must be a whole number of at least 0, got ${count}`);
    }
    if (role === "attacker" && count > this.state.soldiers - 1) {
      throw new GameRuleError(`${this.name} cannot lose ${count}: it must keep at least 1 soldier`);
    }
    if (role === "defender" && count > this.state.soldiers) {
      throw new GameRuleError(`${this.name} cannot lose ${count}: it only has ${this.state.soldiers}`);
    }
  }

  /** Removes soldiers killed in a battle. An attacker keeps at least 1; a defender may reach 0. */
  lose(count: number, role: BattleRole): void {
    this.assertCanLose(count, role);
    this.state.soldiers -= count;
  }

  /** Throws unless this country has been beaten down to 0 and is waiting to be conquered. */
  assertDefeated(): void {
    if (!this.isDefeated) {
      throw new GameRuleError(`${this.name} still has ${this.state.soldiers} soldiers and is not conquered`);
    }
  }

  /** Hands the defeated country to its conqueror, with the conquest bonus as its soldiers. */
  conquer(newOwnerId: string, bonusSoldiers: number): void {
    this.assertDefeated();
    if (!Number.isInteger(bonusSoldiers) || bonusSoldiers < 1) {
      throw new GameRuleError(`${this.name}: the conquest bonus must be a whole number of at least 1, got ${bonusSoldiers}`);
    }
    this.state.ownerId = newOwnerId;
    this.state.soldiers = bonusSoldiers;
  }

  // ------------------------------------------------------- copies out

  /** A plain copy for saving. */
  toData(): CountryData {
    return { ...this.state };
  }

  /** A read-only copy for showing. */
  toView(): CountryView {
    return { ...this.state };
  }
}
