import { COMMENTARY_SOURCES, EVENT_ID_DIGITS, EVENT_TYPES, MAX_COMMENTARY_LENGTH, MAX_EVENT_PAYLOAD_BYTES, MAX_EVENTS_PER_SAVE, MAX_REASON_LENGTH } from "./records";
import type { CommentarySource, NewEvent, StoredEvent } from "./records";
import { InvalidEventError, TooManyEventsError } from "./errors";

// The rules every repository applies to events, so the real database and the fake accept and refuse
// exactly the same things.

/** "000042": the document id of event 42. */
export function eventId(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1 || seq >= 10 ** EVENT_ID_DIGITS) {
    throw new RangeError(`Event numbers run from 1 to ${10 ** EVENT_ID_DIGITS - 1}, got ${seq}`);
  }
  return String(seq).padStart(EVENT_ID_DIGITS, "0");
}

const MAX_DEPTH = 20; // Firestore allows maps nested 20 deep

/** Throws unless `value` is plain data that Firestore can store. Arrays may not contain arrays directly. */
function assertStorable(value: unknown, path: string, depth: number, parentIsArray: boolean): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new InvalidEventError(`${path} is not a finite number`);
    return;
  }
  if (value === undefined) throw new InvalidEventError(`${path} is undefined (leave the field out instead)`);
  if (depth > MAX_DEPTH) throw new InvalidEventError(`${path} is nested more than ${MAX_DEPTH} levels deep`);
  if (Array.isArray(value)) {
    if (parentIsArray) throw new InvalidEventError(`${path} is a list directly inside a list, which cannot be stored`);
    value.forEach((item, i) => assertStorable(item, `${path}[${i}]`, depth + 1, true));
    return;
  }
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    for (const [key, item] of Object.entries(value)) {
      if (key === "" || /^__.*__$/.test(key)) throw new InvalidEventError(`${path} has the reserved or empty field name "${key}"`);
      assertStorable(item, `${path}.${key}`, depth + 1, false);
    }
    return;
  }
  throw new InvalidEventError(`${path} is not plain data (${typeof value})`);
}

/** Checks a batch of new events. Throws before anything is written. */
export function validateNewEvents(events: readonly NewEvent[], options: { firstMustBeGameCreated?: boolean } = {}): void {
  if (!Array.isArray(events)) throw new InvalidEventError("events must be a list");
  if (events.length > MAX_EVENTS_PER_SAVE) throw new TooManyEventsError(events.length, MAX_EVENTS_PER_SAVE);
  if (options.firstMustBeGameCreated && events[0]?.type !== "game_created") {
    throw new InvalidEventError("The first event of a game must be of type game_created");
  }
  events.forEach((event, i) => {
    const at = `event ${i + 1}`;
    if (typeof event !== "object" || event === null) throw new InvalidEventError(`${at} is not an object`);
    if (!(EVENT_TYPES as readonly string[]).includes(event.type)) {
      throw new InvalidEventError(`${at} has an unknown type "${String(event.type)}"`);
    }
    if (!Number.isInteger(event.round) || event.round < 1) throw new InvalidEventError(`${at} needs a round of at least 1`);
    if (event.actorId !== null && (typeof event.actorId !== "string" || event.actorId === "")) {
      throw new InvalidEventError(`${at} needs an actorId that is a player id or null`);
    }
    if (event.reason !== undefined && (typeof event.reason !== "string" || event.reason.trim() === "" || event.reason.length > MAX_REASON_LENGTH)) {
      throw new InvalidEventError(`${at} has a reason that is empty or longer than ${MAX_REASON_LENGTH} characters`);
    }
    if (typeof event.payload !== "object" || event.payload === null || Array.isArray(event.payload)) {
      throw new InvalidEventError(`${at} needs a payload that is an object`);
    }
    assertStorable(event.payload, `${at} payload`, 1, false);
    const bytes = new TextEncoder().encode(JSON.stringify(event.payload)).length;
    if (bytes > MAX_EVENT_PAYLOAD_BYTES) {
      throw new InvalidEventError(`${at} payload is ${bytes} bytes, more than the limit of ${MAX_EVENT_PAYLOAD_BYTES}`);
    }
  });
}

/** The commentary text to store (trimmed), or an error if it is empty or too long. */
export function validateCommentary(text: unknown): string {
  if (typeof text !== "string" || text.trim() === "") throw new InvalidEventError("Commentary cannot be empty");
  const trimmed = text.trim();
  if (trimmed.length > MAX_COMMENTARY_LENGTH) {
    throw new InvalidEventError(`Commentary is ${trimmed.length} characters, more than the limit of ${MAX_COMMENTARY_LENGTH}`);
  }
  return trimmed;
}

/** The source to store with commentary, or an error if it is not one of the known sources. */
export function validateCommentarySource(source: unknown): CommentarySource {
  if (typeof source !== "string" || !(COMMENTARY_SOURCES as readonly string[]).includes(source)) {
    throw new InvalidEventError(`Commentary source must be one of ${COMMENTARY_SOURCES.join(", ")}`);
  }
  return source as CommentarySource;
}

/** Numbers and time-stamps new events. Optional fields that are absent are left out, never set to undefined. */
export function stampEvents(events: readonly NewEvent[], firstSeq: number, now: Date): StoredEvent[] {
  return events.map((event, i) => {
    const stored: StoredEvent = {
      seq: firstSeq + i,
      type: event.type,
      round: event.round,
      actorId: event.actorId,
      payload: structuredClone(event.payload),
      createdAt: now,
    };
    if (event.reason !== undefined) stored.reason = event.reason;
    return stored;
  });
}
