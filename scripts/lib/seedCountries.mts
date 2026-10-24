import { readFileSync } from "node:fs";
import type { Firestore } from "firebase-admin/firestore";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { SEED_BATCH_SIZE, batchesOf, planCountrySeed } from "@/data/countrySeed";
import type { CountryRecord } from "@/domain/ports";
import { redact } from "@/lib/redact";
import { SEED_USAGE, SeedUsageError, parseSeedArgs } from "./seedCli.mts";
import type { SeedMode } from "./seedCli.mts";

// The seed script's main flow. Everything it needs from the outside (printing, asking, connecting) is handed in,
// so tests can run the whole thing against the emulator with scripted answers.

export interface SeedIo {
  log(line?: string): void;
  /** Asks the person a question and returns what they typed. */
  ask(question: string): Promise<string>;
  /** False when there is no person at a keyboard (a pipe, a script, a test). */
  interactive: boolean;
}

export interface SeedTarget {
  kind: "emulator" | "real";
  /** The first line shown to the person, e.g. "REAL PROJECT frtdan017-geopolitics-game". */
  label: string;
  projectId: string;
  db: Firestore;
  close(): Promise<void>;
}

export interface SeedDeps {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  io: SeedIo;
  connect: (env: Record<string, string | undefined>) => Promise<SeedTarget>;
  /** The records to seed. Defaults to the 234 countries from the committed data files. */
  records?: readonly CountryRecord[];
}

const SECRET_NAMES = ["FIREBASE_ADMIN_PRIVATE_KEY", "FIREBASE_ADMIN_CLIENT_EMAIL", "GEMINI_API_KEY", "NEXT_PUBLIC_FIREBASE_API_KEY"];

const plural = (n: number, word: string, many: string = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const count = (n: number) => n.toLocaleString("en-US");
const these = (n: number, word: string) => (n === 1 ? `this 1 ${word}` : `these ${n} ${word}s`);

/** Runs the seed. Returns the exit code: 0 done, 1 cancelled or failed, 2 wrong usage. */
export async function runSeed(deps: SeedDeps): Promise<number> {
  const { io, env } = deps;
  let options;
  try {
    options = parseSeedArgs(deps.argv);
  } catch (error) {
    if (error instanceof SeedUsageError) {
      io.log(`${error.message}\n\n${SEED_USAGE}`);
      return 2;
    }
    throw error;
  }
  if (options.help) {
    io.log(SEED_USAGE);
    return 0;
  }

  let target: SeedTarget | undefined;
  try {
    const records = deps.records ?? loadCountryRecords();
    if (options.mode === "preview") return preview(records, io);

    target = await deps.connect(env);
    return await compareOrWrite(records, options, target, io);
  } catch (error) {
    const secrets = SECRET_NAMES.map((name) => env[name]).filter((v): v is string => Boolean(v));
    io.log(`\nSeed failed: ${redact(error instanceof Error ? error.message : String(error), secrets)}`);
    return 1;
  } finally {
    await target?.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------- preview

function dataFileInfo(): string[] {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));
  const population = read("worldometers-population-2026.json") as { _meta: { retrievedOn: string; rowCount: number } };
  return [
    `  population : data/worldometers-population-2026.json  (${population._meta.rowCount} rows, retrieved ${population._meta.retrievedOn})`,
    "  reference  : data/country-reference.json  (codes, names, continents, flags)",
  ];
}

function preview(records: readonly CountryRecord[], io: SeedIo): number {
  const sizes = batchesOf(records).map((b) => b.length);
  const values = new Map<number, number>();
  for (const r of records) values.set(r.soldierValue, (values.get(r.soldierValue) ?? 0) + 1);

  io.log("SEED COUNTRIES: PREVIEW (connects to nothing, reads nothing, writes nothing)");
  io.log("");
  io.log("Data files");
  dataFileInfo().forEach((l) => io.log(l));
  io.log(`Records built: ${records.length}, by the same function the in-memory fake repository uses.`);
  io.log("");
  io.log(`Would write ${plural(records.length, "document")} to the "countries" collection; the document id is the country code.`);
  io.log(`Batches: ${sizes.length} of at most ${SEED_BATCH_SIZE} (sizes ${sizes.join(", ")}).`);
  io.log(`Soldier values: ${[...values.entries()].sort((a, b) => a[0] - b[0]).map(([v, n]) => `${v} x${n}`).join(", ")}`);
  io.log("");
  io.log("A few of them:");
  const show = (r: CountryRecord) =>
    io.log(`  ${r.code}  ${r.name.padEnd(22)} population ${count(r.population).padStart(13)}   soldiers ${r.soldierValue}   ${r.continent}`);
  records.slice(0, 3).forEach(show);
  io.log("  ...");
  records.filter((r) => ["ZA", "VA"].includes(r.code)).forEach(show);
  io.log("");
  io.log("Nothing was written. Next: npm run seed:countries -- --compare   (reads the target, still writes nothing)");
  return 0;
}

// ---------------------------------------------------------------------------------------------- compare / write

async function compareOrWrite(records: readonly CountryRecord[], options: { mode: SeedMode; prune: boolean }, target: SeedTarget, io: SeedIo): Promise<number> {
  // Imported only now, so a preview never loads any database code.
  const { FirestoreCountrySeeder } = await import("@/data/firestore/FirestoreCountrySeeder");
  const seeder = new FirestoreCountrySeeder(target.db);
  const real = target.kind === "real";

  io.log(`SEED COUNTRIES: ${options.mode === "write" ? "WRITE" : "COMPARE (writes nothing)"}`);
  io.log("");
  io.log(`TARGET: ${target.label}`);
  io.log("");

  const existing = await seeder.readExisting();
  const plan = planCountrySeed(records, existing);
  const changes = plan.create.length + plan.update.length;
  const list = (ids: string[]) => (ids.length > 0 ? `  (${ids.join(", ")})` : "");

  io.log(`The "countries" collection currently holds ${plural(existing.allIds.length, "document")}. Against the data files (${records.length}):`);
  io.log(`  to create  : ${plan.create.length}`);
  io.log(`  to replace : ${plan.update.length}${list(plan.update.map((c) => c.code).slice(0, 30))}`);
  io.log(`  unchanged  : ${plan.unchanged.length}`);
  io.log(`  extra      : ${plan.extra.length}${list(plan.extra)}   (in the collection but not in the data files)`);
  if (plan.damaged.length > 0) io.log(`  damaged    : ${plural(plan.damaged.length, "document")} (${plan.damaged.join(", ")})`);

  if (options.mode === "compare") {
    io.log("");
    io.log(`Firestore's own count: ${await seeder.count()}`);
    io.log("");
    if (changes === 0 && plan.extra.length === 0) io.log("IN SYNC: the database already matches the data files. Nothing was written.");
    else io.log(`DIFFERENT: run with --write to apply${plan.extra.length > 0 ? " (add --prune to also delete the extra documents)" : ""}. Nothing was written.`);
    return 0;
  }

  // ---- write
  if (changes === 0) {
    io.log("");
    io.log("Nothing to write: every document is already exactly right.");
  } else {
    if (real && !(await confirm(io, target, `write ${plural(changes, "document")} to the "countries" collection`))) return 1;
    io.log("");
    const result = await seeder.write([...plan.create, ...plan.update], (p) => io.log(`  batch ${p.batch} of ${p.batches}: ${plural(p.size, "document")} written`));
    io.log(`Wrote ${plural(result.written, "document")} in ${plural(result.batches, "batch", "batches")}.`);
  }

  if (plan.extra.length > 0 && !options.prune) {
    io.log("");
    io.log(`${plural(plan.extra.length, "extra document")} left alone (${plan.extra.join(", ")}). Use --write --prune to delete them.`);
  }
  if (options.prune) {
    io.log("");
    if (plan.extra.length === 0) io.log("--prune: there are no extra documents to delete.");
    else {
      io.log(`--prune: this would DELETE exactly ${these(plan.extra.length, "document")}, and nothing else (only in the countries collection):`);
      plan.extra.forEach((id) => io.log(`  countries/${id}`));
      if (real && !(await confirm(io, target, `DELETE ${these(plan.extra.length, "document")} from the "countries" collection`))) return 1;
      const result = await seeder.prune(plan.extra, (p) => io.log(`  batch ${p.batch} of ${p.batches}: ${plural(p.size, "document")} deleted`));
      io.log(`Deleted ${plural(result.deleted, "document")}.`);
    }
  }

  // ---- read back and check
  io.log("");
  io.log("Checking (reading the collection back):");
  const report = await seeder.verify(records);
  if (report.ok) {
    io.log(`  Firestore's own count : ${records.length} (expected ${records.length})`);
    io.log(`  read back             : ${records.length} documents, each identical to the data files, ids equal to the codes`);
    io.log("  order                 : by source rank, the order the game reads them in");
    io.log("");
    io.log(`VERIFIED: the "countries" collection holds exactly the ${records.length} countries from the data files.`);
    return 0;
  }
  io.log("");
  io.log("VERIFICATION FAILED:");
  report.problems.forEach((p) => io.log(`  - ${p}`));
  return 1;
}

/** Makes the person type the project ID. Anything else cancels. Refuses when nobody is at the keyboard. */
async function confirm(io: SeedIo, target: SeedTarget, what: string): Promise<boolean> {
  io.log("");
  if (!io.interactive) {
    io.log(`This would ${what} in the REAL project ${target.projectId}, and needs you to type a confirmation, so it must be run in an interactive terminal. Nothing was changed.`);
    return false;
  }
  io.log(`You are about to ${what} in the REAL project ${target.projectId}.`);
  const typed = (await io.ask(`Type the project ID (${target.projectId}) to confirm, or just press Enter to cancel: `)).trim();
  if (typed !== target.projectId) {
    io.log("Cancelled. Nothing was changed.");
    return false;
  }
  return true;
}
