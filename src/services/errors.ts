// Problems the game service reports. The API turns each into a clear answer (see app/api/_lib/respond.ts).

/** The move was made against an out-of-date view of the game. Nothing was applied. */
export class StaleRevisionError extends Error {
  constructor(readonly currentRevision: number) {
    super("The game has changed since you last looked. Reload it and try again.");
    this.name = "StaleRevisionError";
  }
}

export class GameLimitError extends Error {
  constructor(readonly limit: number) {
    super(`You already have ${limit} games in progress. Finish or win one before starting another.`);
    this.name = "GameLimitError";
  }
}

/** Something in the request is not acceptable (an unknown country, for example). */
export class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadRequestError";
  }
}
