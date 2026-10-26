import type { GameRecord } from "@/domain/ports";
import type { AuthenticatedUser } from "./AuthGuard";

// The owner-only rule. Called by every route that plays a move in an existing game, right after `withUser` has proved
// who is calling and the game has been loaded. The order of the checks is part of the rule:
//   no such game -> 404,  not the owner -> 403,  game finished -> 409,  not the human's turn -> 409.
// Visitors never get this far: with no valid token `withUser` has already answered 401.
//
// The owner is whoever the STORED game says (`ownerUid`). Nothing the browser sends is ever compared.

export type AccessFailure = 403 | 404 | 409;

export class AccessError extends Error {
  constructor(readonly status: AccessFailure, message: string) {
    super(message);
    this.name = "AccessError";
  }
}

type PlayableFacts = Pick<GameRecord, "ownerUid" | "status" | "currentPlayerId" | "humanPlayerId">;

/** The owner and nothing else: 404 if there is no game, 403 if the caller is not the one who started it. */
export function assertOwner<T extends Pick<PlayableFacts, "ownerUid">>(user: Pick<AuthenticatedUser, "uid">, record: T | null | undefined): asserts record is T {
  if (!record) throw new AccessError(404, "We couldn't find that game.");
  if (typeof user.uid !== "string" || user.uid === "" || typeof record.ownerUid !== "string" || user.uid !== record.ownerUid) {
    throw new AccessError(403, "Only the person who started this game can play it.");
  }
}

export function assertCanPlay<T extends PlayableFacts>(user: Pick<AuthenticatedUser, "uid">, record: T | null | undefined): asserts record is T {
  assertOwner(user, record);
  if (record.status !== "in_progress") throw new AccessError(409, "This game is finished.");
  if (record.currentPlayerId !== record.humanPlayerId) throw new AccessError(409, "It isn't your turn.");
}
