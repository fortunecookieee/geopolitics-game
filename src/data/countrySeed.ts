import type { CountryRecord } from "@/domain/ports";

// Pure logic for seeding the `countries` collection: what to write, what to leave, what to delete, and how to
// check the result. No database in here, so it is fully testable. The seed script in scripts/lib (not part of the app) carries it out.

/** Documents written (or deleted) per batch. Firestore allows 500; this is ten times smaller. */
export const SEED_BATCH_SIZE = 50;
/** The largest batch the seeder will accept. */
export const MAX_SEED_BATCH_SIZE = 100;

/** The ids the seeder will touch: country codes, never anything with a slash or a path in it. */
export const COUNTRY_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** What is in the `countries` collection right now. */
export interface ExistingCountries {
  /** Documents that are readable and have exactly the expected fields. */
  good: CountryRecord[];
  /** Documents that are unreadable, or have missing or unexpected fields. */
  badIds: string[];
  /** Every document id in the collection. */
  allIds: string[];
}

export interface SeedPlan {
  desiredCount: number;
  /** Not in the database yet. */
  create: CountryRecord[];
  /** In the database but different (or damaged): will be replaced. */
  update: CountryRecord[];
  /** Already exactly right: left alone. */
  unchanged: string[];
  /** In the database but not in the data files. Left alone unless --prune. Sorted. */
  extra: string[];
  /** The ids of damaged documents (they are replaced, or listed as extra). Sorted. */
  damaged: string[];
}

const FIELDS = ["code", "name", "sourceName", "sourceRank", "population", "soldierValue", "continent", "flag"] as const;

/** The field names a country document must have, exactly. */
export const COUNTRY_FIELDS: readonly string[] = [...FIELDS].sort();

function same(a: CountryRecord, b: CountryRecord): boolean {
  return FIELDS.every((field) => a[field] === b[field]);
}

export function planCountrySeed(desired: readonly CountryRecord[], existing: ExistingCountries): SeedPlan {
  const codes = desired.map((c) => c.code);
  if (new Set(codes).size !== codes.length) throw new Error("The data files contain the same country code twice");
  for (const code of codes) {
    if (!COUNTRY_ID_PATTERN.test(code)) throw new Error(`"${code}" is not a safe document id`);
  }

  const wanted = new Set(codes);
  const have = new Set(existing.allIds);
  const bad = new Set(existing.badIds);
  const good = new Map(existing.good.map((c) => [c.code, c]));

  const plan: SeedPlan = { desiredCount: desired.length, create: [], update: [], unchanged: [], extra: [], damaged: [...bad].sort() };
  for (const record of desired) {
    if (!have.has(record.code)) plan.create.push(record);
    else if (bad.has(record.code) || !good.has(record.code) || !same(good.get(record.code)!, record)) plan.update.push(record);
    else plan.unchanged.push(record.code);
  }
  plan.extra = existing.allIds.filter((id) => !wanted.has(id)).sort();
  return plan;
}

export function batchesOf<T>(items: readonly T[], size: number = SEED_BATCH_SIZE): T[][] {
  if (!Number.isInteger(size) || size < 1 || size > MAX_SEED_BATCH_SIZE) {
    throw new RangeError(`Batch size must be a whole number from 1 to ${MAX_SEED_BATCH_SIZE}, got ${size}`);
  }
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  return batches;
}

export interface VerifyInput {
  desired: readonly CountryRecord[];
  /** Firestore's own count of the documents in the collection. */
  count: number;
  existing: ExistingCountries;
  /** The collection as the app will read it (in order). */
  listed: readonly CountryRecord[];
}

export interface VerifyReport {
  ok: boolean;
  problems: string[];
}

/** Checks the collection against the data files: exactly the right documents, each identical, in the right order. */
export function verifySeed({ desired, count, existing, listed }: VerifyInput): VerifyReport {
  const problems: string[] = [];
  if (count !== desired.length) problems.push(`the collection holds ${count} documents (Firestore's own count), expected exactly ${desired.length}`);
  if (existing.badIds.length > 0) problems.push(`${existing.badIds.length} unreadable or malformed documents: ${existing.badIds.join(", ")}`);

  const wanted = new Set(desired.map((c) => c.code));
  const missing = desired.map((c) => c.code).filter((code) => !existing.allIds.includes(code));
  const extra = existing.allIds.filter((id) => !wanted.has(id));
  if (missing.length > 0) problems.push(`missing documents: ${missing.join(", ")}`);
  if (extra.length > 0) problems.push(`unexpected documents: ${extra.join(", ")}`);
  if (new Set(existing.allIds).size !== existing.allIds.length) problems.push("the same document id appears twice");

  const byCode = new Map(listed.map((c) => [c.code, c]));
  const different = desired.filter((record) => {
    const found = byCode.get(record.code);
    return !found || !same(found, record);
  });
  if (different.length > 0) problems.push(`${different.length} documents differ from the data files: ${different.map((c) => c.code).join(", ")}`);
  if (listed.length === desired.length && desired.some((record, i) => listed[i]?.code !== record.code)) {
    problems.push("the documents do not come back in the order of the source list");
  }
  return { ok: problems.length === 0, problems };
}
