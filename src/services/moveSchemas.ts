import { z } from "zod";
import { NPC_DIFFICULTY_NAMES } from "@/domain/npcSettings";

// What the browser may send. Every move carries the `revision` the browser last saw; the server refuses a stale one.
// The browser sends intentions only ("transfer 2 soldiers from A to B"), never results, ids of users, or names.
// Unknown fields are refused rather than quietly ignored.

const revision = z.number().int().min(1).max(1_000_000);
const code = z.string().min(1).max(10);
const count = z.number().int().min(1).max(500);

export const createGameSchema = z.object({ countryCode: code, difficulty: z.enum(NPC_DIFFICULTY_NAMES).default("normal") }).strict();
export const reinforceSchema = z
  .object({ revision, placements: z.array(z.object({ code, count }).strict()).min(1).max(10) })
  .strict();
export const transferSchema = z.object({ revision, from: code, to: code, count }).strict();
export const attackStartSchema = z.object({ revision, from: code, to: code }).strict();
export const revisionOnlySchema = z.object({ revision }).strict();
export const conquestSchema = z.object({ revision, extraSoldiers: z.number().int().min(0).max(500).default(0) }).strict();

export const listGamesSchema = z
  .object({
    status: z.enum(["in_progress", "won", "lost"]).optional(),
    search: z.string().trim().max(60).optional(),
    sort: z.enum(["newest", "oldest"]).default("newest"),
  })
  .strict();

export const eventsQuerySchema = z
  .object({
    after: z.coerce.number().int().min(0).max(1_000_000).default(0),
    limit: z.coerce.number().int().min(1).max(500).default(200),
  })
  .strict();

export type CreateGameInput = z.input<typeof createGameSchema>;
export type ReinforceInput = z.infer<typeof reinforceSchema>;
export type TransferInput = z.infer<typeof transferSchema>;
export type AttackStartInput = z.infer<typeof attackStartSchema>;
export type RevisionOnlyInput = z.infer<typeof revisionOnlySchema>;
export type ConquestInput = z.infer<typeof conquestSchema>;
export type ListGamesInput = z.infer<typeof listGamesSchema>;
export type EventsQueryInput = z.infer<typeof eventsQuerySchema>;
