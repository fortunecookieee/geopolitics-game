import { GameRuleError } from "./errors";
import { bad, isRecord, readString } from "./validation";

/** Plain data form of a player, as saved in a game snapshot. */
export interface PlayerData {
  id: string;
  name: string;
  isHuman: boolean;
}

/** A read-only copy of a player, safe to hand to the outside world. */
export interface PlayerView {
  readonly id: string;
  readonly name: string;
  readonly isHuman: boolean;
  readonly eliminated: boolean;
  readonly countryCount: number;
}

/**
 * One player: the human or an NPC. It owns who they are and whether they are still in the game.
 * Elimination is permanent: once out, a player never comes back.
 * Who owns which country, and whose turn it is, is tracked by `Game`.
 */
export class Player {
  private readonly state: PlayerData;
  private out: boolean;

  private constructor(state: PlayerData, eliminated: boolean) {
    this.state = state;
    this.out = eliminated;
  }

  /** Builds a player from trusted-shape data, checking every field. */
  static create(data: PlayerData, eliminated = false): Player {
    return Player.read(data, "player", eliminated);
  }

  /** Builds a player from stored data of unknown shape. `label` names it in error messages. */
  static fromData(raw: unknown, label: string, eliminated = false): Player {
    return Player.read(raw, label, eliminated);
  }

  private static read(raw: unknown, label: string, eliminated: boolean): Player {
    if (!isRecord(raw)) bad(`${label} must be an object`);
    if (typeof raw.isHuman !== "boolean") bad(`${label}.isHuman must be true or false`);
    return new Player(
      { id: readString(raw.id, `${label}.id`), name: readString(raw.name, `${label}.name`), isHuman: raw.isHuman },
      eliminated,
    );
  }

  // --------------------------------------------------------------- reading

  get id(): string {
    return this.state.id;
  }

  get name(): string {
    return this.state.name;
  }

  get isHuman(): boolean {
    return this.state.isHuman;
  }

  get isNpc(): boolean {
    return !this.state.isHuman;
  }

  get isEliminated(): boolean {
    return this.out;
  }

  // -------------------------------------------------------------- changing

  /** Takes the player out of the game for good. Their turns are skipped from now on. */
  eliminate(): void {
    if (this.out) throw new GameRuleError(`${this.name} is already eliminated`);
    this.out = true;
  }

  // ------------------------------------------------------- copies out

  /** A plain copy for saving. Elimination is not stored: it follows from owning no countries. */
  toData(): PlayerData {
    return { ...this.state };
  }

  /** A read-only copy for showing, with how many countries they hold right now. */
  toView(countryCount: number): PlayerView {
    return {
      id: this.state.id,
      name: this.state.name,
      isHuman: this.state.isHuman,
      eliminated: this.out,
      countryCount,
    };
  }
}
