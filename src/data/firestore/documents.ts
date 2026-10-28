import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import type { DocumentData } from "firebase-admin/firestore";
import { z } from "zod";
import { InvalidGameDataError } from "@/domain/errors";
import { NPC_DIFFICULTY_NAMES, NPC_PROFILE_NAMES } from "@/domain/npcSettings";
import { COMMENTARY_SOURCES, EVENT_TYPES } from "@/domain/ports";
import type { CountryRecord, GameRecord, StoredEvent } from "@/domain/ports";
import type { GameSnapshot } from "@/domain/Game";

// Turning records into Firestore documents and back. Stored data is checked on the way out, so a
// damaged document produces a clear error that names it instead of a strange failure later.

const timestamp = z.instanceof(Timestamp).transform((t) => t.toDate());

const gameDocSchema = z.object({
  snapshot: z.custom<GameSnapshot>((v) => typeof v === "object" && v !== null && !Array.isArray(v), "must be a map"),
  npc: z
    .object({
      difficulty: z.enum(NPC_DIFFICULTY_NAMES),
      profiles: z.record(z.string().min(1), z.enum(NPC_PROFILE_NAMES)),
    })
    .optional(), // games written before NPC profiles existed have none
  ownerUid: z.string().min(1),
  ownerName: z.string().min(1),
  humanPlayerId: z.string().min(1),
  humanCountryCode: z.string().min(1),
  humanCountryName: z.string().min(1),
  countryNames: z.array(z.string()),
  status: z.enum(["in_progress", "won", "lost"]),
  round: z.number().int().min(1),
  currentPlayerId: z.string().min(1),
  winnerId: z.string().min(1).nullable(),
  result: z
    .object({
      outcome: z.enum(["won", "lost"]),
      winnerId: z.string().min(1).nullable(),
      winnerName: z.string().min(1).nullable(),
      rounds: z.number().int().min(1),
      conquests: z.number().int().min(0),
      countriesConquered: z.array(z.string().min(1)),
      resigned: z.boolean().optional(),
    })
    .nullable()
    .default(null), // games written before the summary existed have none
  lastSeq: z.number().int().min(0),
  aiCommentaryCalls: z.number().int().min(0).default(0), // games written before commentary existed have none
  revision: z.number().int().min(1),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const eventDocSchema = z.object({
  seq: z.number().int().min(1),
  type: z.enum(EVENT_TYPES),
  round: z.number().int().min(1),
  actorId: z.string().min(1).nullable(),
  payload: z.record(z.string(), z.unknown()),
  reason: z.string().optional(),
  commentary: z.string().optional(),
  commentarySource: z.enum(COMMENTARY_SOURCES).optional(),
  createdAt: timestamp,
});

const countryDocSchema = z.object({
  code: z.string().length(2),
  name: z.string().min(1),
  sourceName: z.string().min(1),
  sourceRank: z.number().int().min(1),
  population: z.number().int().min(0),
  soldierValue: z.number().int().min(1).max(9),
  continent: z.string().min(1),
  flag: z.string().min(1),
});

function parse<T>(schema: z.ZodType<T>, data: unknown, where: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".") || "(document)"} ${i.message}`).join("; ");
    throw new InvalidGameDataError(`the stored document ${where} is damaged: ${problems}`);
  }
  return result.data;
}

export function gameDocFromRecord(record: GameRecord): DocumentData {
  const { id: _id, createdAt, updatedAt, ...rest } = record;
  void _id;
  return { ...rest, createdAt: Timestamp.fromDate(createdAt), updatedAt: Timestamp.fromDate(updatedAt) };
}

export function gameRecordFromDoc(id: string, data: DocumentData | undefined): GameRecord {
  return { id, ...parse(gameDocSchema, data, `games/${id}`) };
}

export function eventDocFromStored(event: StoredEvent): DocumentData {
  const { createdAt, ...rest } = event;
  return { ...rest, createdAt: Timestamp.fromDate(createdAt) };
}

export function storedEventFromDoc(gameId: string, docId: string, data: DocumentData | undefined): StoredEvent {
  const where = `games/${gameId}/events/${docId}`;
  const parsed = parse(eventDocSchema, data, where);
  if (String(parsed.seq).padStart(docId.length, "0") !== docId) {
    throw new InvalidGameDataError(`the stored document ${where} is damaged: its number ${parsed.seq} does not match its id`);
  }
  const event: StoredEvent = {
    seq: parsed.seq,
    type: parsed.type,
    round: parsed.round,
    actorId: parsed.actorId,
    payload: parsed.payload,
    createdAt: parsed.createdAt,
  };
  if (parsed.reason !== undefined) event.reason = parsed.reason;
  if (parsed.commentary !== undefined) event.commentary = parsed.commentary;
  if (parsed.commentarySource !== undefined) event.commentarySource = parsed.commentarySource;
  return event;
}

export function countryRecordFromDoc(id: string, data: DocumentData | undefined): CountryRecord {
  return parse(countryDocSchema, data, `countries/${id}`);
}
