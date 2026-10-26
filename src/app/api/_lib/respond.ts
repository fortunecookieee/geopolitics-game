import "server-only";
import { ZodError, type ZodType } from "zod";
import { GameRuleError, InvalidGameDataError } from "@/domain/errors";
import { GameConflictError, GameNotFoundError } from "@/domain/ports";
import { AccessError } from "@/services/assertCanPlay";
import { BadRequestError, GameLimitError, StaleRevisionError } from "@/services/errors";
import { accessFailureResponse } from "./guard";

// Reading a request safely, and turning every kind of problem into one clear, stable JSON answer:
//   { error: "<code>", message: "<a sentence a player can read>" }
// Nothing here prints a token, a body or a stack trace.

const MAX_BODY_CHARS = 16_384;

/** A request that is too big or is not JSON. */
export class RequestError extends Error {
  constructor(readonly status: 400 | 413, message: string) {
    super(message);
    this.name = "RequestError";
  }
}

export async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_CHARS) throw new RequestError(413, "That request is too large.");
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) throw new RequestError(413, "That request is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new RequestError(400, "The request body must be JSON.");
  }
}

export function parseWith<T>(schema: ZodType<T>, data: unknown): T {
  return schema.parse(data);
}

/** The query string as a plain object (only the keys that are present). */
export function queryOf(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}

export function errorResponse(error: unknown): Response {
  const send = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
    Response.json({ error: code, message, ...extra }, { status });

  if (error instanceof AccessError) return accessFailureResponse(error);
  if (error instanceof RequestError) return send(error.status, "invalid_request", error.message);
  if (error instanceof ZodError) {
    return send(400, "invalid_request", "The request wasn't valid.", {
      issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  if (error instanceof BadRequestError) return send(400, "invalid_request", error.message);
  if (error instanceof StaleRevisionError) return send(409, "stale_revision", error.message, { revision: error.currentRevision });
  if (error instanceof GameConflictError) return send(409, "stale_revision", "The game has changed since you last looked. Reload it and try again.", { revision: error.actualRevision });
  if (error instanceof GameLimitError) return send(409, "too_many_games", error.message, { limit: error.limit });
  if (error instanceof GameRuleError) return send(422, "illegal_move", error.message);
  if (error instanceof GameNotFoundError) return send(404, "not_found", "We couldn't find that game.");
  // Anything else is our fault. Say so plainly and give no detail (the detail could name a document or a value).
  console.error("api error:", error instanceof Error ? error.name : typeof error);
  if (error instanceof InvalidGameDataError) return send(500, "server_error", "This game's saved data could not be read.");
  return send(500, "server_error", "Something went wrong on our side. Please try again.");
}
