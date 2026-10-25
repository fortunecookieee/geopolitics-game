import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { afterEach, describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { FirestoreCountryRepository, FirestoreEventRepository, FirestoreGameRepository } from "@/data/firestore";
import { FirestoreCountrySeeder } from "../../scripts/lib/FirestoreCountrySeeder.mts";
import type { NewEvent } from "@/domain/ports";
import { connectToEmulator, type EmulatorConnection } from "../../scripts/lib/emulatorConnection.mts";
import { requireEmulator } from "../../scripts/lib/emulatorGuard.mts";
import { SMOKE_OWNER, SmokeRefusal, SmokeSupport } from "../../scripts/lib/smokeSupport.mts";
import { runSmoke, type Repositories, type SupportApi } from "../../scripts/lib/smokeTest.mts";
import type { ScriptIo, ScriptTarget } from "../../scripts/lib/targets.mts";
import { newGame } from "../helpers/games";

// Task 3.6, proved on the Firestore emulator only: the whole smoke script, its clean-up, and its guards.
// `npm run test:emulator` starts the emulator, runs this, and stops it. Nothing here can reach a real project.

const open: EmulatorConnection[] = [];
afterEach(async () => {
  while (open.length > 0) await open.pop()!.close();
});

async function freshDatabase() {
  const connection = await connectToEmulator({ clear: true });
  open.push(connection);
  const { db } = connection;
  const games = new FirestoreGameRepository(db);
  return { db, connection, games, events: new FirestoreEventRepository(db), support: new SmokeSupport(db) };
}

const created: NewEvent = { type: "game_created", round: 1, actorId: null, payload: {} };
const turn = (n: number): NewEvent => ({ type: "turn_ended", round: 1, actorId: "p0", payload: { n } });

const gameCount = async (db: Firestore) => (await db.collection("games").count().get()).data().count;
const eventCount = async (db: Firestore) => (await db.collectionGroup("events").count().get()).data().count;

async function stamps(db: Firestore, collection: string) {
  const snap = await db.collection(collection).get();
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.updateTime.toMillis()]));
}

function scriptedIo(answers: string[] = [], interactive = true) {
  const lines: string[] = [];
  const asked: string[] = [];
  const queue = [...answers];
  const io: ScriptIo = {
    interactive,
    log: (line = "") => void lines.push(line),
    ask: async (question) => {
      asked.push(question);
      return queue.shift() ?? "";
    },
  };
  return { io, lines, asked, text: () => lines.join("\n") };
}

function targetFor(connection: EmulatorConnection, kind: "emulator" | "real" = "emulator", projectId = connection.projectId): () => Promise<ScriptTarget> {
  return async () => ({
    kind,
    label: kind === "real" ? `REAL PROJECT ${projectId}` : `EMULATOR (${connection.host}, project ${connection.projectId})`,
    projectId,
    db: connection.db,
    close: async () => {},
    publicApi: { baseUrl: `http://${connection.host}/v1/projects/${connection.projectId}/databases/(default)/documents` },
  });
}

const neverConnect = async (): Promise<ScriptTarget> => {
  throw new Error("this must not connect");
};

const realRepos = (target: ScriptTarget): Repositories => ({
  games: new FirestoreGameRepository(target.db),
  events: new FirestoreEventRepository(target.db),
  countries: new FirestoreCountryRepository(target.db),
});

/** The real repositories, with one thing deliberately broken, to prove the script reports it and still cleans up. */
function withFault(patch: (repos: Repositories) => Repositories) {
  return async (target: ScriptTarget) => patch(realRepos(target));
}

function runWith(connection: EmulatorConnection, argv: string[], extra: Partial<Parameters<typeof runSmoke>[0]> = {}, answers: string[] = [], kind: "emulator" | "real" = "emulator", interactive = true) {
  const run = scriptedIo(answers, interactive);
  return {
    run,
    result: runSmoke({ argv, env: {}, io: run.io, connect: targetFor(connection, kind, kind === "real" ? "frtdan-pretend-real-project" : connection.projectId), ...extra }),
  };
}

// ============================================================================================ the guards

describe("smoke support: it refuses anything that is not a smoke-test game", () => {
  async function realOwnersGame() {
    const ctx = await freshDatabase();
    const saved = await ctx.games.create({ ownerUid: "a-real-user-uid", ownerName: "Real Person", game: newGame(), initialEvents: [created, turn(1)] });
    return { ...ctx, id: saved.record.id, record: saved.record };
  }

  it("will not plant an event in, or delete, a game owned by someone else, and leaves it exactly as it was", async () => {
    const { db, support, games, events, id, record } = await realOwnersGame();
    await expect(support.plantStrayEvent(id, 9)).rejects.toThrow(SmokeRefusal);
    await expect(support.plantStrayEvent(id, 9)).rejects.toThrow(/does not belong to the smoke-test owner/);
    await expect(support.deleteGame(id)).rejects.toThrow(/does not belong to the smoke-test owner, so it will not be touched/);
    expect(await games.find(id)).toEqual(record);
    expect((await events.listAfter(id, 0)).events.map((e) => e.seq)).toEqual([1, 2]);
    expect(await gameCount(db)).toBe(1);
  });

  it("refuses an owner that only looks like the smoke owner", async () => {
    const { db, support, games } = await freshDatabase();
    for (const ownerUid of ["smoke-test-do-not-use-2", "SMOKE-TEST-DO-NOT-USE", "smoke-test", "smoke-test-do-not-use ", "xsmoke-test-do-not-use"]) {
      const saved = await games.create({ ownerUid, ownerName: "x", game: newGame(), initialEvents: [created] });
      await expect(support.deleteGame(saved.record.id), JSON.stringify(ownerUid)).rejects.toThrow(/does not belong to the smoke-test owner/);
      await expect(support.plantStrayEvent(saved.record.id, 5), JSON.stringify(ownerUid)).rejects.toThrow(/does not belong to the smoke-test owner/);
    }
    expect(await gameCount(db)).toBe(5);
  });

  it("refuses ids that are not plain game ids (paths, odd lengths), and games that do not exist", async () => {
    const { db, support, id } = await realOwnersGame();
    await db.collection("users").doc("u1").set({ keep: "me" });
    for (const bad of ["games/" + id, `../users/u1`, "", "short", "x".repeat(21), `${id}/events/000001`, id.toLowerCase().slice(0, 19), 123 as unknown as string]) {
      await expect(support.deleteGame(bad), JSON.stringify(bad)).rejects.toThrow(/is not a game id/);
      await expect(support.plantStrayEvent(bad, 1), JSON.stringify(bad)).rejects.toThrow(/is not a game id/);
    }
    await expect(support.deleteGame("AAAAAAAAAAAAAAAAAAAA")).rejects.toThrow(/does not exist/);
    await expect(support.plantStrayEvent("AAAAAAAAAAAAAAAAAAAA", 3)).rejects.toThrow(/does not exist/);
    expect((await db.collection("users").doc("u1").get()).exists).toBe(true);
    expect(await gameCount(db)).toBe(1);
  });

  it("for a smoke game it plants the stray event, and deletes the game with all of its events and nothing else", async () => {
    const { db, support, games, events } = await freshDatabase();
    const other = await games.create({ ownerUid: "a-real-user-uid", ownerName: "Real", game: newGame(), initialEvents: [created, turn(1), turn(2)] });
    await db.collection("users").doc("u1").set({ keep: "me" });
    await db.collection("countries").doc("ZA").set({ keep: "me too" });
    const smoke = await games.create({ ownerUid: SMOKE_OWNER, ownerName: "SMOKE", game: newGame(), initialEvents: [created, turn(1), turn(2)] });

    await support.plantStrayEvent(smoke.record.id, 7);
    expect((await events.listAfter(smoke.record.id, 0)).events.map((e) => e.seq)).toEqual([1, 2, 3, 7]);
    await expect(support.plantStrayEvent(smoke.record.id, 7)).rejects.toThrow(); // already there: never overwrites

    expect(await support.deleteGame(smoke.record.id)).toEqual({ eventsDeleted: 4 });
    expect((await db.collection("games").doc(smoke.record.id).get()).exists).toBe(false);
    expect((await db.collection("games").doc(smoke.record.id).collection("events").listDocuments()).length).toBe(0);
    // everything that was not a smoke game is untouched
    expect(await games.find(other.record.id)).toEqual(other.record);
    expect((await events.listAfter(other.record.id, 0)).events.length).toBe(3);
    expect((await db.collection("users").doc("u1").get()).exists).toBe(true);
    expect((await db.collection("countries").doc("ZA").get()).exists).toBe(true);
    await expect(support.deleteGame(smoke.record.id)).rejects.toThrow(/does not exist/);
  });

  it("finds the leftovers: only smoke-owned games, in order", async () => {
    const { support, games } = await freshDatabase();
    await games.create({ ownerUid: "someone", ownerName: "x", game: newGame(), initialEvents: [created] });
    const a = await games.create({ ownerUid: SMOKE_OWNER, ownerName: "x", game: newGame(), initialEvents: [created] });
    const b = await games.create({ ownerUid: SMOKE_OWNER, ownerName: "x", game: newGame(), initialEvents: [created] });
    expect(await support.findLeftovers()).toEqual([a.record.id, b.record.id].sort());
  });
});

// ============================================================================================ the whole run

describe("the smoke test, run in this process against the emulator", () => {
  it("a preview connects to nothing and changes nothing", async () => {
    const { db } = await freshDatabase();
    const run = scriptedIo();
    expect(await runSmoke({ argv: [], env: {}, io: run.io, connect: neverConnect })).toBe(0);
    expect(await gameCount(db)).toBe(0);
  });

  it("passes every step, then leaves no game and no event behind", async () => {
    const { db, connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"]);
    expect(await result, run.text()).toBe(0);
    const text = run.text();
    expect(text).toMatch(/TARGET: EMULATOR/);
    expect(text).not.toMatch(/\bFAIL\b|INCONCLUSIVE|^ {2}- /m);
    for (const wanted of [
      /ok   create game A and read it back as an identical Game/,
      /ok   refuse a save made from an old revision, changing nothing/,
      /ok   two simultaneous saves of the same revision: exactly one wins/,
      /ok   write about 120 events and read them back in pages of 50, in order {2}\(120 events, 3 pages\)/,
      /ok   attach commentary once, and refuse a second time, leaving the game untouched/,
      /ok   create game B, make it lost, then list the owner's games.*\(both composite indexes answered\)/,
      /ok   a save that collides with a stray event is refused and leaves nothing half-written/,
      /ok   stranger's view: can get the smoke game by its id/,
      /ok   stranger's view: cannot list the games collection/,
      /ok   stranger's view: cannot create, change or delete a game/,
      /ok   stranger's view: the game is exactly as it was/,
      /ok   delete every throwaway game and its events, and check that nothing is left {2}\(2 games and 123 events deleted, 0 left\)/,
      /18 passed, 0 failed, 0 skipped/,
      /SMOKE TEST PASSED on the EMULATOR\./,
    ]) expect(text).toMatch(wanted);
    expect(await gameCount(db)).toBe(0);
    expect(await eventCount(db)).toBe(0);
  });

  it("only reads the countries when they are already there, and never touches users or other people's games", async () => {
    const { db, connection, games } = await freshDatabase();
    await new FirestoreCountrySeeder(db).write(loadCountryRecords());
    await db.collection("users").doc("u1").set({ displayName: "Keep", createdAt: new Date() });
    const real = await games.create({ ownerUid: "a-real-user-uid", ownerName: "Real", game: newGame(), initialEvents: [created, turn(1)] });
    const before = { countries: await stamps(db, "countries"), users: await stamps(db, "users"), games: await stamps(db, "games") };

    const { run, result } = runWith(connection, ["--run"]);
    expect(await result, run.text()).toBe(0);
    expect(run.text()).toMatch(/\(234 identical\)/);
    expect(run.text()).not.toMatch(/seeded them first/);
    expect(await stamps(db, "countries")).toEqual(before.countries);
    expect(await stamps(db, "users")).toEqual(before.users);
    expect(await stamps(db, "games")).toEqual(before.games);
    expect(await games.find(real.record.id)).toEqual(real.record);
    expect(await eventCount(db)).toBe(2);
  });

  it("stops before creating anything when throwaway games from an earlier run are still there, and --cleanup-only clears them", async () => {
    const { db, connection, games } = await freshDatabase();
    const real = await games.create({ ownerUid: "a-real-user-uid", ownerName: "Real", game: newGame(), initialEvents: [created] });
    const left1 = await games.create({ ownerUid: SMOKE_OWNER, ownerName: "x", game: newGame(), initialEvents: [created, turn(1)] });
    const left2 = await games.create({ ownerUid: SMOKE_OWNER, ownerName: "x", game: newGame(), initialEvents: [created] });

    const blocked = runWith(connection, ["--run"]);
    expect(await blocked.result).toBe(1);
    expect(blocked.run.text()).toMatch(/2 throwaway games from an earlier run are still there/);
    expect(blocked.run.text()).toMatch(/Run: npm run smoke:live -- --cleanup-only/);
    expect(blocked.run.text()).toMatch(/SMOKE TEST NOT RUN: clear the leftovers first\. Nothing was created\./);
    expect(await gameCount(db)).toBe(3);

    const sweep = runWith(connection, ["--cleanup-only"]);
    expect(await sweep.result).toBe(0);
    const text = sweep.run.text();
    expect(text).toMatch(new RegExp(`games/${[left1.record.id, left2.record.id].sort()[0]}\\n {2}games/${[left1.record.id, left2.record.id].sort()[1]}`));
    expect(text).toMatch(/Deleted 2 games and 3 events\./);
    expect(text).toMatch(/CLEAN: no throwaway games are left\./);
    expect(await gameCount(db)).toBe(1);
    expect(await games.find(real.record.id)).toEqual(real.record);

    const nothing = runWith(connection, ["--cleanup-only"]);
    expect(await nothing.result).toBe(0);
    expect(nothing.run.text()).toMatch(/Nothing to do\./);
  });
});

// ============================================================================================ when something goes wrong

describe("the smoke test reports a problem, and still cleans up", () => {
  it("a broken list is reported, the other steps still run, and nothing is left behind", async () => {
    const { db, connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], {
      makeRepositories: withFault((r) => ({
        ...r,
        games: {
          create: r.games.create.bind(r.games),
          find: r.games.find.bind(r.games),
          load: r.games.load.bind(r.games),
          save: r.games.save.bind(r.games),
          listForOwner: async () => {
            throw new Error("injected fault: the list failed (a missing index would look like this)");
          },
        },
      })),
    });
    expect(await result).toBe(1);
    const text = run.text();
    expect(text).toMatch(/FAIL create game B, make it lost, then list the owner's games[^\n]*\n {6}injected fault: the list failed/);
    expect(text).toMatch(/ok   a save that collides with a stray event is refused/);
    expect(text).toMatch(/ok   delete every throwaway game and its events, and check that nothing is left {2}\(2 games and 123 events deleted, 0 left\)/);
    expect(text).toMatch(/SMOKE TEST FAILED:/);
    expect(text).toMatch(/create game B, make it lost, then list the owner's games.*: injected fault/);
    expect(await gameCount(db)).toBe(0);
    expect(await eventCount(db)).toBe(0);
  });

  /** The real guarded support, except that "delete" quietly does nothing. */
  const brokenDelete = (target: ScriptTarget): SupportApi => {
    const real = new SmokeSupport(target.db);
    return {
      findLeftovers: real.findLeftovers.bind(real),
      plantStrayEvent: real.plantStrayEvent.bind(real),
      deleteGame: async () => ({ eventsDeleted: 0 }),
    };
  };

  it("a clean-up that does not really delete is reported as a FAILURE, not passed over", async () => {
    const { db, connection, support } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], { makeSupport: brokenDelete });
    expect(await result).toBe(1);
    expect(run.text()).toMatch(/FAIL delete every throwaway game and its events, and check that nothing is left\n {6}2 throwaway games still left after clean-up/);
    expect(run.text()).toMatch(/SMOKE TEST FAILED:/);
    expect(await gameCount(db)).toBe(2); // the test proves the script noticed; the real support then clears them
    for (const id of await support.findLeftovers()) await support.deleteGame(id);
    expect(await gameCount(db)).toBe(0);
  });

  it("--cleanup-only that cannot delete says CLEAN-UP INCOMPLETE and fails", async () => {
    const { db, connection, games, support } = await freshDatabase();
    await games.create({ ownerUid: SMOKE_OWNER, ownerName: "x", game: newGame(), initialEvents: [created] });
    const { run, result } = runWith(connection, ["--cleanup-only"], { makeSupport: brokenDelete });
    expect(await result).toBe(1);
    expect(run.text()).toMatch(/CLEAN-UP INCOMPLETE: 1 game still there/);
    expect(await gameCount(db)).toBe(1);
    for (const id of await support.findLeftovers()) await support.deleteGame(id);
  });

  it("events that come back out of order are caught", async () => {
    const { db, connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], {
      makeRepositories: withFault((r) => ({
        ...r,
        events: {
          get: r.events.get.bind(r.events),
          attachCommentary: r.events.attachCommentary.bind(r.events),
          listAfter: async (...args) => {
            const page = await r.events.listAfter(...args);
            return { ...page, events: [...page.events].reverse() };
          },
        },
      })),
    });
    expect(await result).toBe(1);
    expect(run.text()).toMatch(/FAIL write about 120 events[^\n]*\n {6}the events did not come back as 1, 2, 3 \.\.\. with no gaps or repeats/);
    expect(await gameCount(db)).toBe(0);
  });

  it("a game that cannot be created makes the steps that need it skip, not crash, and the clean-up still passes", async () => {
    const { db, connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], {
      makeRepositories: withFault((r) => ({
        ...r,
        games: {
          create: async () => {
            throw new Error("injected fault: cannot create");
          },
          find: r.games.find.bind(r.games),
          load: r.games.load.bind(r.games),
          save: r.games.save.bind(r.games),
          listForOwner: r.games.listForOwner.bind(r.games),
        },
      })),
    });
    expect(await result).toBe(1);
    const text = run.text();
    expect(text).toMatch(/FAIL create game A/);
    expect(text).toMatch(/- save a move: new revision, new event number\n {6}skipped: an earlier step it depends on did not complete/);
    expect(text).toMatch(/ok   delete every throwaway game and its events, and check that nothing is left {2}\(0 games and 0 events deleted, 0 left\)/);
    expect(await gameCount(db)).toBe(0);
  });
});

// ============================================================================================ the stranger's view

describe("the stranger's view of the deployed rules", () => {
  const stub = (status: number, error: unknown): typeof fetch => (async () => new Response(JSON.stringify({ error }), { status })) as unknown as typeof fetch;

  it("is INCONCLUSIVE, never a pass, when even the allowed request is blocked for another reason (a restricted key)", async () => {
    const { db, connection } = await freshDatabase();
    const blocked = stub(403, { status: "PERMISSION_DENIED", details: [{ reason: "API_KEY_HTTP_REFERRER_BLOCKED" }] });
    const { run, result } = runWith(connection, ["--run"], { fetch: blocked });
    expect(await result, run.text()).toBe(0);
    const text = run.text();
    expect(text).toMatch(/INCONCLUSIVE, not a pass/);
    expect(text).toMatch(/SMOKE TEST PASSED on the EMULATOR, EXCEPT that the stranger's-view step was INCONCLUSIVE/);
    expect(text).not.toMatch(/ok   stranger's view/);
    expect(await gameCount(db)).toBe(0);
  });

  it("is INCONCLUSIVE when the network gives no answer", async () => {
    const { connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], { fetch: (async () => { throw new Error("offline"); }) as unknown as typeof fetch });
    expect(await result, run.text()).toBe(0);
    expect(run.text()).toMatch(/INCONCLUSIVE, not a pass: the first request .* got no answer from the network/);
  });

  it("FAILS when the deployed rules themselves refuse a stranger's get of a game", async () => {
    const { db, connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], { fetch: stub(403, { status: "PERMISSION_DENIED", message: "Missing or insufficient permissions." }) });
    expect(await result).toBe(1);
    expect(run.text()).toMatch(/FAIL stranger's view: can get the smoke game by its id\n {6}the deployed rules REFUSED a stranger's get of one game \(HTTP 403 PERMISSION_DENIED\)/);
    expect(await gameCount(db)).toBe(0);
  });

  /** Loads the given rules into the emulator for the duration of `work`, then puts the real rules back. */
  async function withRules(rules: string, work: () => Promise<void>) {
    const { host, projectId } = await requireEmulator();
    const [hostname, port] = host.split(":");
    const good = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
    const load = async (text: string) => (await initializeTestEnvironment({ projectId, firestore: { rules: text, host: hostname, port: Number(port) } })).cleanup();
    await load(rules);
    try {
      await work();
    } finally {
      await load(good);
    }
  }
  const goodRules = () => readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
  const loosen = (from: string, to: string) => {
    const text = goodRules();
    expect(text).toContain(from);
    return text.replace(from, to);
  };

  it("notices if the deployed rules ever let a stranger LIST the games, and still cleans up", async () => {
    const { db, connection } = await freshDatabase();
    await withRules(loosen("allow get: if true;\n      allow list: if false;", "allow get: if true;\n      allow list: if true;"), async () => {
      const { run, result } = runWith(connection, ["--run"]);
      expect(await result).toBe(1);
      expect(run.text()).toMatch(/FAIL stranger's view: cannot list the games collection\n {6}listing games should be refused by the rules, got HTTP 200/);
      expect(run.text()).toMatch(/0 left\)/);
    });
    expect(await gameCount(db)).toBe(0);
  });

  it("notices if the deployed rules ever let a stranger WRITE a game, and still removes what the stranger made", async () => {
    const { db, connection } = await freshDatabase();
    await withRules(loosen("allow list: if false;\n      allow write: if false;", "allow list: if false;\n      allow write: if true;"), async () => {
      const { run, result } = runWith(connection, ["--run"]);
      expect(await result).toBe(1);
      expect(run.text()).toMatch(/FAIL stranger's view: cannot create, change or delete a game\n {6}a stranger's create should be refused by the rules, got HTTP 200/);
      expect(run.text()).toMatch(/0 left\)/);
    });
    expect(await gameCount(db)).toBe(0);
  });

  it("the real rules are back in force after those two experiments", async () => {
    const { connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"]);
    expect(await result, run.text()).toBe(0);
    expect(run.text()).toMatch(/stranger's view: cannot list the games collection/);
  });
});

// ============================================================================================ as it will run on a real project

describe("the smoke test when the target is a REAL project (simulated: the database is the emulator)", () => {
  const PROJECT = "frtdan-pretend-real-project";
  const SENTINELS = {
    FIREBASE_ADMIN_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nSENTINELKEYBODY0123456789abcdef\n-----END PRIVATE KEY-----\n",
    GEMINI_API_KEY: "SENTINEL-GEMINI-KEY-0123456789",
    NEXT_PUBLIC_FIREBASE_API_KEY: "SENTINEL-PUBLIC-API-KEY-0123456789",
  };

  it("shows the project ID and runs only after the project ID is typed", async () => {
    const { db, connection } = await freshDatabase();
    await new FirestoreCountrySeeder(db).write(loadCountryRecords()); // a real project already has its countries
    const { run, result } = runWith(connection, ["--run"], { env: SENTINELS }, [PROJECT], "real");
    expect(await result, run.text()).toBe(0);
    expect(run.text()).toMatch(new RegExp(`TARGET: REAL PROJECT ${PROJECT}`));
    expect(run.text()).toMatch(new RegExp(`You are about to run the smoke test: create throwaway games owned by smoke-test-do-not-use, then delete them in the REAL project ${PROJECT}\\.`));
    expect(run.text()).toMatch(/SMOKE TEST PASSED on REAL PROJECT frtdan-pretend-real-project\./);
    expect(run.asked).toHaveLength(1);
    expect(run.asked[0]).toContain(`Type the project ID (${PROJECT}) to confirm`);
    expect(await gameCount(db)).toBe(0); // and it cleaned up
  });

  it("FAILS the countries checks if a real project has no countries (the emulator alone seeds them), and still cleans up", async () => {
    const { db, connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], {}, [PROJECT], "real");
    expect(await result).toBe(1);
    expect(run.text()).toMatch(/FAIL read the 234 countries and compare them with the data files \(read only\)\n {6}the countries collection holds 0 documents, expected 234/);
    expect(run.text()).toMatch(/FAIL stranger's view: can list the countries/);
    expect(run.text()).not.toMatch(/seeded them first/);
    expect(await gameCount(db)).toBe(0);
  });

  it("creates nothing on anything but the exact project ID, or without a person at the keyboard", async () => {
    for (const answer of ["", "yes", PROJECT.toUpperCase(), `${PROJECT}x`]) {
      const { db, connection } = await freshDatabase();
      const { run, result } = runWith(connection, ["--run"], {}, [answer], "real");
      expect(await result, JSON.stringify(answer)).toBe(1);
      expect(run.text()).toMatch(/Cancelled\. Nothing was changed\./);
      expect(await gameCount(db)).toBe(0);
    }
    const { db, connection } = await freshDatabase();
    const { run, result } = runWith(connection, ["--run"], {}, [PROJECT], "real", false);
    expect(await result).toBe(1);
    expect(run.text()).toMatch(/must be run in an interactive terminal\. Nothing was changed\./);
    expect(run.asked).toEqual([]);
    expect(await gameCount(db)).toBe(0);
  });

  it("--cleanup-only also needs the project ID typed before it deletes anything", async () => {
    const { db, connection, games } = await freshDatabase();
    await games.create({ ownerUid: SMOKE_OWNER, ownerName: "x", game: newGame(), initialEvents: [created] });
    const wrong = runWith(connection, ["--cleanup-only"], {}, ["no"], "real");
    expect(await wrong.result).toBe(1);
    expect(wrong.run.text()).toMatch(/You are about to DELETE this 1 throwaway game and its events in the REAL project/);
    expect(await gameCount(db)).toBe(1);
    const right = runWith(connection, ["--cleanup-only"], {}, [PROJECT], "real");
    expect(await right.result).toBe(0);
    expect(await gameCount(db)).toBe(0);
  });

  it("prints nothing from the environment except the project ID", async () => {
    const { db, connection } = await freshDatabase();
    await new FirestoreCountrySeeder(db).write(loadCountryRecords());
    const { run, result } = runWith(connection, ["--run"], { env: SENTINELS }, [PROJECT], "real");
    await result;
    const everything = `${run.text()}\n${run.asked.join("\n")}`;
    expect(everything).not.toMatch(/SENTINEL|BEGIN PRIVATE KEY/);
    expect(everything).toContain(PROJECT);
  });
});

// ============================================================================================ the real script, in a child process

describe("the real script, run as `npm run smoke:live` runs it, against the emulator", () => {
  function script(args: string[]) {
    const result = spawnSync("node_modules/.bin/tsx", ["--conditions=react-server", "scripts/smoke-live.mts", ...args], {
      cwd: process.cwd(),
      // a hand-made environment: only the emulator's address and demo project, never anything real
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? "",
        FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? "",
        GCLOUD_PROJECT: process.env.GCLOUD_PROJECT ?? "",
      } as unknown as NodeJS.ProcessEnv,
      encoding: "utf8",
      timeout: 180_000,
    });
    return { code: result.status, out: `${result.stdout}${result.stderr}` };
  }

  it("preview, run, a blocked run, and the clean-up", async () => {
    const { db } = await freshDatabase();

    const preview = script([]);
    expect(preview.code).toBe(0);
    expect(preview.out).toMatch(/PREVIEW/);
    expect(await gameCount(db)).toBe(0);

    const run = script(["--run"]);
    expect(run.code, run.out).toBe(0);
    expect(run.out).toMatch(/TARGET: EMULATOR/);
    expect(run.out).toMatch(/18 passed, 0 failed, 0 skipped/);
    expect(run.out).toMatch(/SMOKE TEST PASSED on the EMULATOR\./);
    expect(await gameCount(db)).toBe(0);
    expect(await eventCount(db)).toBe(0);

  });

  it("a leftover game blocks the run, and --cleanup-only clears it", async () => {
    const { db, games } = await freshDatabase();
    await games.create({ ownerUid: SMOKE_OWNER, ownerName: "x", game: newGame(), initialEvents: [created, turn(1)] });
    const blocked = script(["--run"]);
    expect(blocked.code).toBe(1);
    expect(blocked.out).toMatch(/SMOKE TEST NOT RUN: clear the leftovers first/);
    expect(await gameCount(db)).toBe(1);
    const sweep = script(["--cleanup-only"]);
    expect(sweep.code, sweep.out).toBe(0);
    expect(sweep.out).toMatch(/Deleted 1 game and 2 events\./);
    expect(sweep.out).toMatch(/CLEAN: no throwaway games are left\./);
    expect(await gameCount(db)).toBe(0);
  });
});
