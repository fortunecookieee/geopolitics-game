/** Errors the repositories raise. Services and API routes turn them into friendly messages. */

export class GameNotFoundError extends Error {
  constructor(readonly gameId: string) {
    super(`Game "${gameId}" was not found.`);
    this.name = "GameNotFoundError";
  }
}

/** The game was saved by someone else since it was loaded. The API turns this into "please retry". */
export class GameConflictError extends Error {
  constructor(
    readonly gameId: string,
    readonly expectedRevision: number,
    readonly actualRevision: number,
  ) {
    super(
      `This game changed since it was loaded (expected revision ${expectedRevision}, found ${actualRevision}). Please retry.`,
    );
    this.name = "GameConflictError";
  }
}

export class EventNotFoundError extends Error {
  constructor(
    readonly gameId: string,
    readonly seq: number,
  ) {
    super(`Event ${seq} of game "${gameId}" was not found.`);
    this.name = "EventNotFoundError";
  }
}

/** An event (or commentary) that cannot be stored. Raised before anything is written. */
export class InvalidEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidEventError";
  }
}

export class TooManyEventsError extends InvalidEventError {
  constructor(
    readonly count: number,
    readonly max: number,
  ) {
    super(`A single save can hold at most ${max} events, but this one has ${count}. Split the work into smaller saves.`);
    this.name = "TooManyEventsError";
  }
}

/** An event number that should be free is already taken: the event log and the game are out of step. */
export class EventSequenceError extends Error {
  constructor(
    readonly gameId: string,
    readonly firstSeq: number,
  ) {
    super(
      `The new events of game "${gameId}" (from event ${firstSeq}) collide with events that already exist, ` +
        `so the event log is out of step with the game. Nothing was saved.`,
    );
    this.name = "EventSequenceError";
  }
}
