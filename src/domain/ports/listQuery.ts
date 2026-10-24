import type { GameStatus } from "../Game";
import { MAX_GAMES_LISTED } from "./records";

// The exact shape of the "my games" query, described as plain data. The Firestore repository builds its
// query from this description, the in-memory one filters and sorts by it, and a test works out which
// Firestore index the query needs and checks it against firestore.indexes.json.

export interface ListGamesOptions {
  status?: GameStatus;
  /** 1 to MAX_GAMES_LISTED; defaults to MAX_GAMES_LISTED. */
  limit?: number;
}

export interface ListQueryPlan {
  collection: "games";
  filters: { field: "ownerUid" | "status"; op: "=="; value: string }[];
  orderBy: { field: "createdAt"; direction: "asc" | "desc" }[];
  limit: number;
}

export function planListQuery(ownerUid: string, options: ListGamesOptions = {}): ListQueryPlan {
  if (typeof ownerUid !== "string" || ownerUid === "") throw new RangeError("ownerUid must be a non-empty string");
  const limit = options.limit ?? MAX_GAMES_LISTED;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_GAMES_LISTED) {
    throw new RangeError(`limit must be a whole number from 1 to ${MAX_GAMES_LISTED}, got ${limit}`);
  }
  const filters: ListQueryPlan["filters"] = [{ field: "ownerUid", op: "==", value: ownerUid }];
  if (options.status !== undefined) filters.push({ field: "status", op: "==", value: options.status });
  return { collection: "games", filters, orderBy: [{ field: "createdAt", direction: "desc" }], limit };
}

/** The shape of one entry in firestore.indexes.json. */
export interface IndexSpec {
  collectionGroup: string;
  queryScope: "COLLECTION";
  fields: { fieldPath: string; order: "ASCENDING" | "DESCENDING" }[];
}

/** The composite index Firestore needs to answer a plan: equality fields first, then the sort fields. */
export function requiredIndex(plan: ListQueryPlan): IndexSpec {
  return {
    collectionGroup: plan.collection,
    queryScope: "COLLECTION",
    fields: [
      ...plan.filters.map((f) => ({ fieldPath: f.field, order: "ASCENDING" as const })),
      ...plan.orderBy.map((o) => ({ fieldPath: o.field, order: o.direction === "asc" ? ("ASCENDING" as const) : ("DESCENDING" as const) })),
    ],
  };
}
