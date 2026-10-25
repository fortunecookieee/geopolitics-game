import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { planCountrySeed } from "@/data/countrySeed";
import { FirestoreCountryRepository } from "@/data/firestore";
import { FirestoreCountrySeeder } from "../../scripts/lib/FirestoreCountrySeeder.mts";
import { connectToEmulator, type EmulatorConnection } from "../../scripts/lib/emulatorConnection.mts";
import { runSeed, type SeedIo, type SeedTarget } from "../../scripts/lib/seedCountries.mts";

// Task 3.4, proved on the Firestore emulator only. `npm run test:emulator` starts the emulator, runs this, and stops it.
// Nothing here can reach a real project (see scripts/lib/emulatorGuard.mts).

const desired = loadCountryRecords();
const open: EmulatorConnection[] = [];

afterEach(async () => {
  while (open.length > 0) await open.pop()!.close();
});

async function freshDatabase() {
  const connection = await connectToEmulator({ clear: true });
  open.push(connection);
  const db = connection.db;
  return { db, connection, seeder: new FirestoreCountrySeeder(db), repo: new FirestoreCountryRepository(db) };
}

const countDocs = async (db: Firestore, collection = "countries") => (await db.collection(collection).count().get()).data().count;

/** Every country document's id and last-write time: if nothing is written, this does not change. */
async function stamps(db: Firestore) {
  const snap = await db.collection("countries").get();
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.updateTime.toMillis()]));
}

// ===================================================================================== the seeder class

describe("seeder: writing", () => {
  it("writes all 234 under their country codes, in 5 batches of at most 50, and reads back identical", async () => {
    const { db, seeder, repo } = await freshDatabase();
    const sizes: number[] = [];
    const result = await seeder.write(desired, (p) => sizes.push(p.size));
    expect(result).toEqual({ batches: 5, written: 234 });
    expect(sizes).toEqual([50, 50, 50, 50, 34]);

    expect(await countDocs(db)).toBe(234);
    const ids = (await db.collection("countries").listDocuments()).map((r) => r.id).sort();
    expect(ids).toEqual(desired.map((c) => c.code).sort());
    expect(await repo.list()).toEqual(desired);
    expect(await seeder.verify(desired)).toEqual({ ok: true, problems: [] });
  });

  it("writing the same records again leaves exactly 234 documents, no duplicates", async () => {
    const { db, seeder } = await freshDatabase();
    await seeder.write(desired);
    await seeder.write(desired);
    expect(await countDocs(db)).toBe(234);
    expect((await seeder.verify(desired)).ok).toBe(true);
  });

  it("replaces a changed document, a damaged one and one with unexpected fields, and nothing else", async () => {
    const { db, seeder } = await freshDatabase();
    await seeder.write(desired);
    const before = await stamps(db);

    await db.collection("countries").doc("ZA").update({ population: 1 });
    await db.collection("countries").doc("FR").set({ junk: true });
    await db.collection("countries").doc("IN").update({ extraField: "surprise" });
    const plan = planCountrySeed(desired, await seeder.readExisting());
    expect(plan.update.map((c) => c.code).sort()).toEqual(["FR", "IN", "ZA"]);
    expect(plan.create).toEqual([]);
    expect(plan.damaged).toEqual(["FR", "IN"]);

    await seeder.write(plan.update);
    expect((await seeder.verify(desired)).ok).toBe(true);
    const after = await stamps(db);
    for (const code of Object.keys(before)) {
      if (!["ZA", "FR", "IN"].includes(code)) expect(after[code], `${code} should not have been touched`).toBe(before[code]);
    }
  });

  it("refuses a batch size that is too large, or not a whole number", async () => {
    const { seeder } = await freshDatabase();
    await expect(seeder.write(desired, undefined, 101)).rejects.toThrow(RangeError);
    await expect(seeder.write(desired, undefined, 0)).rejects.toThrow(RangeError);
    await expect(seeder.write(desired, undefined, 2.5)).rejects.toThrow(RangeError);
    await seeder.write(desired, undefined, 100);
  });
});

describe("seeder: verifying and pruning", () => {
  async function seededWithExtras() {
    const ctx = await freshDatabase();
    await ctx.seeder.write(desired);
    await ctx.db.collection("countries").doc("ZZ").set({ stray: 1 });
    await ctx.db.collection("countries").doc("old-test").set({ stray: 2 });
    // documents that live in OTHER collections, which pruning must never touch
    await ctx.db.collection("games").doc("g1").set({ keep: "me" });
    await ctx.db.collection("games").doc("g1").collection("events").doc("000001").set({ keep: "me too" });
    await ctx.db.collection("users").doc("u1").set({ keep: "me as well" });
    return ctx;
  }

  it("verify() fails while extra documents exist, naming them", async () => {
    const { seeder } = await seededWithExtras();
    const report = await seeder.verify(desired);
    expect(report.ok).toBe(false);
    expect(report.problems.join(" ")).toMatch(/236 documents/);
    expect(report.problems.join(" ")).toMatch(/unexpected documents: ZZ, old-test/);
  });

  it("prune() deletes exactly the listed documents in countries, and nothing in any other collection", async () => {
    const { db, seeder } = await seededWithExtras();
    const plan = planCountrySeed(desired, await seeder.readExisting());
    expect(plan.extra).toEqual(["ZZ", "old-test"]);

    expect(await seeder.prune(plan.extra)).toEqual({ batches: 1, deleted: 2 });
    expect(await countDocs(db)).toBe(234);
    expect((await seeder.verify(desired)).ok).toBe(true);
    expect((await db.collection("games").doc("g1").get()).exists).toBe(true);
    expect((await db.collection("games").doc("g1").collection("events").doc("000001").get()).exists).toBe(true);
    expect((await db.collection("users").doc("u1").get()).exists).toBe(true);
  });

  it("prune() refuses anything that is not a plain country code, and deletes nothing", async () => {
    const { db, seeder } = await seededWithExtras();
    for (const id of ["games/g1", "countries/ZZ", "../users/u1", "", "a b", "x".repeat(65)]) {
      await expect(seeder.prune(["ZZ", id]), JSON.stringify(id)).rejects.toThrow(/only works on plain country codes/);
    }
    expect((await db.collection("countries").doc("ZZ").get()).exists).toBe(true);
    expect((await db.collection("games").doc("g1").get()).exists).toBe(true);
    expect(await countDocs(db)).toBe(236);
  });

  it("write() refuses a record whose code is not a plain code, and writes nothing", async () => {
    const { db, seeder } = await freshDatabase();
    await expect(seeder.write([desired[0], { ...desired[1], code: "games/g1" }])).rejects.toThrow(/plain country codes/);
    expect(await countDocs(db)).toBe(0);
    expect((await db.collection("games").doc("g1").get()).exists).toBe(false);
  });
});

// ===================================================================================== the whole flow, in this process

function scriptedIo(answers: string[], interactive = true) {
  const lines: string[] = [];
  const asked: string[] = [];
  const queue = [...answers];
  const io: SeedIo = {
    interactive,
    log: (line = "") => void lines.push(line),
    ask: async (question) => {
      asked.push(question);
      return queue.shift() ?? "";
    },
  };
  return { io, lines, asked, text: () => lines.join("\n") };
}

function targetFor(connection: EmulatorConnection, kind: "emulator" | "real", projectId = connection.projectId): () => Promise<SeedTarget> {
  return async () => ({
    kind,
    label: kind === "real" ? `REAL PROJECT ${projectId}` : `EMULATOR (${connection.host}, project ${connection.projectId})`,
    projectId,
    db: connection.db,
    close: async () => {},
  });
}

describe("seed flow on the emulator: preview, compare, write, re-run, prune", () => {
  it("preview writes nothing, compare writes nothing, write fills it and verifies", async () => {
    const { db, connection } = await freshDatabase();

    const preview = scriptedIo([]);
    expect(await runSeed({ argv: [], env: {}, io: preview.io, connect: targetFor(connection, "emulator") })).toBe(0);
    expect(await countDocs(db)).toBe(0);

    const compare = scriptedIo([]);
    expect(await runSeed({ argv: ["--compare"], env: {}, io: compare.io, connect: targetFor(connection, "emulator") })).toBe(0);
    expect(compare.text()).toMatch(/TARGET: EMULATOR/);
    expect(compare.text()).toMatch(/currently holds 0 documents/);
    expect(compare.text()).toMatch(/to create  : 234/);
    expect(compare.text()).toMatch(/DIFFERENT: run with --write to apply\. Nothing was written\./);
    expect(await countDocs(db)).toBe(0);

    const write = scriptedIo([]);
    expect(await runSeed({ argv: ["--write"], env: {}, io: write.io, connect: targetFor(connection, "emulator") })).toBe(0);
    const text = write.text();
    expect(text).toMatch(/batch 1 of 5: 50 documents written/);
    expect(text).toMatch(/batch 5 of 5: 34 documents written/);
    expect(text).toMatch(/Wrote 234 documents in 5 batches\./);
    expect(text).toMatch(/Firestore's own count : 234 \(expected 234\)/);
    expect(text).toMatch(/VERIFIED: the "countries" collection holds exactly the 234 countries from the data files\./);
    expect(write.asked).toEqual([]); // the emulator needs no typed confirmation
    expect(await countDocs(db)).toBe(234);
    expect(await new FirestoreCountryRepository(db).list()).toEqual(desired);
  });

  it("running it a second time changes nothing at all: no document is written, same result", async () => {
    const { db, connection } = await freshDatabase();
    const first = scriptedIo([]);
    await runSeed({ argv: ["--write"], env: {}, io: first.io, connect: targetFor(connection, "emulator") });
    const before = await stamps(db);

    const second = scriptedIo([]);
    expect(await runSeed({ argv: ["--write"], env: {}, io: second.io, connect: targetFor(connection, "emulator") })).toBe(0);
    expect(second.text()).toMatch(/Nothing to write: every document is already exactly right\./);
    expect(second.text()).toMatch(/to create  : 0/);
    expect(second.text()).toMatch(/unchanged  : 234/);
    expect(second.text()).toMatch(/VERIFIED/);
    expect(second.text()).not.toMatch(/Wrote /);
    expect(await stamps(db)).toEqual(before); // not one document was touched
    expect(await countDocs(db)).toBe(234);

    const compare = scriptedIo([]);
    await runSeed({ argv: ["--compare"], env: {}, io: compare.io, connect: targetFor(connection, "emulator") });
    expect(compare.text()).toMatch(/IN SYNC: the database already matches the data files\. Nothing was written\./);
    expect(compare.text()).toMatch(/Firestore's own count: 234/);
  });

  it("prune: lists exactly what it would delete, deletes only that, and leaves other collections alone", async () => {
    const { db, connection } = await freshDatabase();
    await runSeed({ argv: ["--write"], env: {}, io: scriptedIo([]).io, connect: targetFor(connection, "emulator") });
    await db.collection("countries").doc("ZZ").set({ stray: 1 });
    await db.collection("countries").doc("XX1").set({ stray: 2 });
    await db.collection("games").doc("g1").set({ keep: "me" });

    const without = scriptedIo([]);
    expect(await runSeed({ argv: ["--write"], env: {}, io: without.io, connect: targetFor(connection, "emulator") })).toBe(1);
    expect(without.text()).toMatch(/2 extra documents left alone \(XX1, ZZ\)\. Use --write --prune to delete them\./);
    expect(without.text()).toMatch(/VERIFICATION FAILED/);
    expect(without.text()).toMatch(/unexpected documents: XX1, ZZ/);
    expect(await countDocs(db)).toBe(236);

    const pruned = scriptedIo([]);
    expect(await runSeed({ argv: ["--write", "--prune"], env: {}, io: pruned.io, connect: targetFor(connection, "emulator") })).toBe(0);
    const text = pruned.text();
    expect(text).toMatch(/--prune: this would DELETE exactly these 2 documents, and nothing else \(only in the countries collection\):\n {2}countries\/XX1\n {2}countries\/ZZ\n/);
    expect(text).toMatch(/Deleted 2 documents\./);
    expect(text).toMatch(/VERIFIED/);
    expect(await countDocs(db)).toBe(234);
    expect((await db.collection("games").doc("g1").get()).exists).toBe(true);
  });
});

// ===================================================================================== as it will run against the real project

describe("seed flow when the target is a REAL project (simulated: the database is the emulator)", () => {
  const FAKE_PROJECT = "frtdan-pretend-real-project";
  const SENTINELS = {
    FIREBASE_ADMIN_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nSENTINELKEYBODY0123456789abcdef\n-----END PRIVATE KEY-----\n",
    GEMINI_API_KEY: "SENTINEL-GEMINI-KEY-0123456789",
    FIREBASE_ADMIN_CLIENT_EMAIL: "sentinel@sentinel.iam.gserviceaccount.com",
  };

  it("shows the project ID and the plan, and writes only after the project ID is typed", async () => {
    const { db, connection } = await freshDatabase();
    const run = scriptedIo([FAKE_PROJECT]);
    const code = await runSeed({ argv: ["--write"], env: SENTINELS, io: run.io, connect: targetFor(connection, "real", FAKE_PROJECT) });
    expect(code).toBe(0);
    const text = run.text();
    expect(text).toMatch(new RegExp(`TARGET: REAL PROJECT ${FAKE_PROJECT}`));
    expect(text).toMatch(new RegExp(`You are about to write 234 documents to the "countries" collection in the REAL project ${FAKE_PROJECT}\\.`));
    expect(run.asked).toHaveLength(1);
    expect(run.asked[0]).toContain(`Type the project ID (${FAKE_PROJECT}) to confirm`);
    expect(await countDocs(db)).toBe(234);
  });

  it("cancels, writing nothing, on anything other than the exact project ID", async () => {
    for (const answer of ["", "yes", "y", "YES", FAKE_PROJECT.toUpperCase(), `${FAKE_PROJECT}x`, " other-project "]) {
      const { db, connection } = await freshDatabase();
      const run = scriptedIo([answer]);
      expect(await runSeed({ argv: ["--write"], env: {}, io: run.io, connect: targetFor(connection, "real", FAKE_PROJECT) }), JSON.stringify(answer)).toBe(1);
      expect(run.text()).toMatch(/Cancelled\. Nothing was changed\./);
      expect(await countDocs(db)).toBe(0);
    }
  });

  it("accepts the project ID with stray spaces around it (as typed in a terminal)", async () => {
    const { db, connection } = await freshDatabase();
    expect(await runSeed({ argv: ["--write"], env: {}, io: scriptedIo([`  ${FAKE_PROJECT}  `]).io, connect: targetFor(connection, "real", FAKE_PROJECT) })).toBe(0);
    expect(await countDocs(db)).toBe(234);
  });

  it("refuses to write when nobody is at the keyboard", async () => {
    const { db, connection } = await freshDatabase();
    const run = scriptedIo([FAKE_PROJECT], false);
    expect(await runSeed({ argv: ["--write"], env: {}, io: run.io, connect: targetFor(connection, "real", FAKE_PROJECT) })).toBe(1);
    expect(run.text()).toMatch(/needs you to type a confirmation, so it must be run in an interactive terminal\. Nothing was changed\./);
    expect(run.asked).toEqual([]);
    expect(await countDocs(db)).toBe(0);
  });

  it("--compare against a real project never asks, and writes nothing", async () => {
    const { db, connection } = await freshDatabase();
    const run = scriptedIo([]);
    expect(await runSeed({ argv: ["--compare"], env: {}, io: run.io, connect: targetFor(connection, "real", FAKE_PROJECT) })).toBe(0);
    expect(run.asked).toEqual([]);
    expect(await countDocs(db)).toBe(0);
  });

  it("a second run has nothing to change, so it asks nothing", async () => {
    const { connection } = await freshDatabase();
    await runSeed({ argv: ["--write"], env: {}, io: scriptedIo([FAKE_PROJECT]).io, connect: targetFor(connection, "real", FAKE_PROJECT) });
    const again = scriptedIo([]);
    expect(await runSeed({ argv: ["--write"], env: {}, io: again.io, connect: targetFor(connection, "real", FAKE_PROJECT) })).toBe(0);
    expect(again.asked).toEqual([]);
    expect(again.text()).toMatch(/Nothing to write/);
    expect(again.text()).toMatch(/VERIFIED/);
  });

  it("--prune lists exactly what it would delete and needs its own typed project ID", async () => {
    const { db, connection } = await freshDatabase();
    await runSeed({ argv: ["--write"], env: {}, io: scriptedIo([FAKE_PROJECT]).io, connect: targetFor(connection, "real", FAKE_PROJECT) });
    await db.collection("countries").doc("ZZ").set({ stray: 1 });
    await db.collection("games").doc("g1").set({ keep: "me" });

    const wrong = scriptedIo(["no"]);
    expect(await runSeed({ argv: ["--write", "--prune"], env: {}, io: wrong.io, connect: targetFor(connection, "real", FAKE_PROJECT) })).toBe(1);
    expect(wrong.text()).toMatch(/\n {2}countries\/ZZ\n/);
    expect(wrong.asked).toHaveLength(1); // nothing needed writing, so the only question is about the deletion
    expect(wrong.asked[0]).toContain(FAKE_PROJECT);
    expect(wrong.text()).toMatch(new RegExp(`You are about to DELETE this 1 document from the "countries" collection in the REAL project ${FAKE_PROJECT}\\.`));
    expect((await db.collection("countries").doc("ZZ").get()).exists).toBe(true);

    const right = scriptedIo([FAKE_PROJECT]);
    expect(await runSeed({ argv: ["--write", "--prune"], env: {}, io: right.io, connect: targetFor(connection, "real", FAKE_PROJECT) })).toBe(0);
    expect(right.text()).toMatch(/Deleted 1 document\./);
    expect((await db.collection("countries").doc("ZZ").get()).exists).toBe(false);
    expect((await db.collection("games").doc("g1").get()).exists).toBe(true);
    expect(await countDocs(db)).toBe(234);
  });

  it("when there is both something to write and something to delete, it asks twice, in that order", async () => {
    const { db, connection } = await freshDatabase();
    await new FirestoreCountrySeeder(db).write(desired.slice(0, 100));
    await db.collection("countries").doc("ZZ").set({ stray: 1 });
    const run = scriptedIo([FAKE_PROJECT, FAKE_PROJECT]);
    expect(await runSeed({ argv: ["--write", "--prune"], env: {}, io: run.io, connect: targetFor(connection, "real", FAKE_PROJECT) })).toBe(0);
    expect(run.asked).toHaveLength(2);
    expect(run.text().indexOf("You are about to write 134 documents")).toBeLessThan(run.text().indexOf("You are about to DELETE"));
    expect(await countDocs(db)).toBe(234);
  });

  it("prints nothing from the environment except the project ID", async () => {
    const { connection } = await freshDatabase();
    const run = scriptedIo([FAKE_PROJECT]);
    await runSeed({ argv: ["--write"], env: SENTINELS, io: run.io, connect: targetFor(connection, "real", FAKE_PROJECT) });
    const everything = `${run.text()}\n${run.asked.join("\n")}`;
    for (const value of Object.values(SENTINELS)) expect(everything).not.toContain(value);
    expect(everything).not.toMatch(/SENTINEL|BEGIN PRIVATE KEY/);
    expect(everything).toContain(FAKE_PROJECT);
  });
});

// ===================================================================================== the real script, in a child process

describe("the real script, run as `npm run seed:countries` runs it, against the emulator", () => {
  function script(args: string[]) {
    const result = spawnSync("node_modules/.bin/tsx", ["--conditions=react-server", "scripts/seed-countries.mts", ...args], {
      cwd: process.cwd(),
      // a hand-made environment: only the emulator's address and demo project, never anything real
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? "",
        FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? "",
        GCLOUD_PROJECT: process.env.GCLOUD_PROJECT ?? "",
      } as unknown as NodeJS.ProcessEnv,
      encoding: "utf8",
      timeout: 120_000,
    });
    return { code: result.status, out: `${result.stdout}${result.stderr}` };
  }

  it("preview, write, verify, re-run with zero changes, then prune", async () => {
    const { db } = await freshDatabase();

    const preview = script([]);
    expect(preview.code).toBe(0);
    expect(preview.out).toMatch(/PREVIEW/);
    expect(await countDocs(db)).toBe(0);

    const write = script(["--write"]);
    expect(write.code, write.out).toBe(0);
    expect(write.out).toMatch(/TARGET: EMULATOR/);
    expect(write.out).toMatch(/Wrote 234 documents in 5 batches\./);
    expect(write.out).toMatch(/VERIFIED: the "countries" collection holds exactly the 234 countries/);
    expect(await countDocs(db)).toBe(234);
    const stamped = await stamps(db);

    const again = script(["--write"]);
    expect(again.code, again.out).toBe(0);
    expect(again.out).toMatch(/Nothing to write: every document is already exactly right\./);
    expect(again.out).toMatch(/VERIFIED/);
    expect(await stamps(db)).toEqual(stamped);

    await db.collection("countries").doc("ZZ").set({ stray: 1 });
    await db.collection("games").doc("g1").set({ keep: "me" });
    const compare = script(["--compare"]);
    expect(compare.code).toBe(0);
    expect(compare.out).toMatch(/extra      : 1  \(ZZ\)/);
    expect(compare.out).toMatch(/DIFFERENT/);
    expect(await countDocs(db)).toBe(235);

    const prune = script(["--write", "--prune"]);
    expect(prune.code, prune.out).toBe(0);
    expect(prune.out).toMatch(/\n {2}countries\/ZZ\n/);
    expect(prune.out).toMatch(/Deleted 1 document\./);
    expect(prune.out).toMatch(/VERIFIED/);
    expect(await countDocs(db)).toBe(234);
    expect((await db.collection("games").doc("g1").get()).exists).toBe(true);

    expect(script(["--compare"]).out).toMatch(/IN SYNC/);
  });
});
