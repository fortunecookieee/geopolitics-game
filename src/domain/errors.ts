/** A move that breaks the rules of the game (wrong owner, too few soldiers, game over...). */
export class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameRuleError";
  }
}

/** Saved game data that is missing, malformed or inconsistent. */
export class InvalidGameDataError extends Error {
  constructor(message: string) {
    super(`Invalid game data: ${message}`);
    this.name = "InvalidGameDataError";
  }
}
