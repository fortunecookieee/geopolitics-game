import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  Timestamp,
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectToEmulator, type EmulatorConnection } from "../../scripts/lib/emulatorConnection.mts";
import { requireEmulator } from "../../scripts/lib/emulatorGuard.mts";

// firestore.rules, tested as a BROWSER would meet them: signed out, or signed in as a particular user.
// Firebase's rules testing tool runs against the local emulator (refused unless it is local and a demo- project).
// Run with `npm run test:emulator`. The server (Admin SDK) is not subject to these rules; see the last group.

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const { host, projectId } = await requireEmulator();
  const [hostname, port] = host.split(":");
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"), host: hostname, port: Number(port) },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

const NOW = Timestamp.fromDate(new Date("2026-11-01T10:00:00Z"));

beforeEach(async () => {
  await testEnv.clearFirestore();
  // Documents the browser will try to read, put in with the rules switched off (as the server would).
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "countries/ZA"), { code: "ZA", name: "South Africa", population: 65453084 });
    await setDoc(doc(db, "countries/IN"), { code: "IN", name: "India", population: 1476625576 });
    await setDoc(doc(db, "games/g1"), { ownerUid: "alice", ownerName: "Alice", status: "in_progress", round: 1, createdAt: NOW });
    await setDoc(doc(db, "games/g1/events/000001"), { seq: 1, type: "game_created", round: 1, actorId: null, payload: {}, createdAt: NOW });
    await setDoc(doc(db, "games/g1/events/000002"), { seq: 2, type: "turn_ended", round: 1, actorId: "p0", payload: {}, createdAt: NOW });
    await setDoc(doc(db, "games/g1/events/000003"), { seq: 3, type: "turn_ended", round: 1, actorId: "p1", payload: {}, createdAt: NOW });
    await setDoc(doc(db, "users/alice"), { displayName: "Alice", createdAt: NOW });
    await setDoc(doc(db, "users/bob"), { displayName: "Bob", createdAt: NOW });
    await setDoc(doc(db, "stats/s1"), { secret: "x" });
    await setDoc(doc(db, "games/g1/private/p1"), { secret: "y" });
    await setDoc(doc(db, "games/g1/events/000001/notes/n1"), { secret: "z" });
  });
});

// The tool hands back Firebase's compat database type; the modular functions below accept it at run time.
const signedOut = () => testEnv.unauthenticatedContext().firestore() as unknown as Firestore;
const signedInAs = (uid: string) => testEnv.authenticatedContext(uid).firestore() as unknown as Firestore;

/** The request must be refused by the rules. A failure says which request was wrongly allowed. */
async function denied(request: Promise<unknown>, label = "this request"): Promise<void> {
  try {
    await assertFails(request);
  } catch {
    throw new Error(`${label} should have been DENIED, but the rules allowed it (or failed for another reason)`);
  }
}

/** The request must be allowed by the rules. A failure says which request was wrongly refused. */
async function allowed<T>(request: Promise<T>, label = "this request"): Promise<T> {
  try {
    return await assertSucceeds(request);
  } catch (error) {
    throw new Error(`${label} should have been ALLOWED, but was refused: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  }
}

/** Everyone who might knock on the door: a stranger, the game's owner, and some other signed-in user. */
const everyone: [string, () => Firestore][] = [
  ["a signed-out visitor", signedOut],
  ["alice (the game's owner)", () => signedInAs("alice")],
  ["bob (another signed-in user)", () => signedInAs("bob")],
];

const goodProfile = () => ({ displayName: "Dave", createdAt: serverTimestamp() });

// ================================================================================================ countries

describe("rules: countries", () => {
  describe.each(everyone)("%s", (_who, db) => {
    it("can get one country and list them all", async () => {
      await allowed(getDoc(doc(db(), "countries/ZA")));
      const all = await allowed(getDocs(collection(db(), "countries")));
      expect(all.size).toBe(2);
    });

    it("cannot create, change or delete a country", async () => {
      await denied(setDoc(doc(db(), "countries/ZZ"), { code: "ZZ" }));
      await denied(addDoc(collection(db(), "countries"), { code: "ZZ" }));
      await denied(updateDoc(doc(db(), "countries/ZA"), { population: 1 }));
      await denied(setDoc(doc(db(), "countries/ZA"), { code: "ZA", name: "Hacked" }));
      await denied(deleteDoc(doc(db(), "countries/ZA")));
    });
  });
});

// ================================================================================================ games

describe("rules: games", () => {
  describe.each(everyone)("%s", (_who, db) => {
    it("can get a single game by its link, even one that does not exist", async () => {
      const game = await allowed(getDoc(doc(db(), "games/g1")));
      expect(game.data()?.ownerName).toBe("Alice");
      const missing = await allowed(getDoc(doc(db(), "games/doesNotExist")));
      expect(missing.exists()).toBe(false);
    });

    it("cannot list the games collection, in any form", async () => {
      await denied(getDocs(collection(db(), "games")));
      await denied(getDocs(query(collection(db(), "games"), where("ownerUid", "==", "alice"))));
      await denied(getDocs(query(collection(db(), "games"), where("ownerUid", "==", "alice"), where("status", "==", "in_progress"), orderBy("createdAt", "desc"))));
      await denied(getDocs(query(collection(db(), "games"), limit(1))));
    });

    it("cannot reach games through a collection-group query", async () => {
      await denied(getDocs(collectionGroup(db(), "games")));
    });

    it("cannot create, change or delete a game", async () => {
      await denied(setDoc(doc(db(), "games/g2"), { ownerUid: "alice" }));
      await denied(addDoc(collection(db(), "games"), { ownerUid: "alice" }));
      await denied(updateDoc(doc(db(), "games/g1"), { status: "won" }));
      await denied(updateDoc(doc(db(), "games/g1"), { ownerUid: "bob" }));
      await denied(setDoc(doc(db(), "games/g1"), { ownerUid: "bob", status: "won" }));
      await denied(deleteDoc(doc(db(), "games/g1")));
    });
  });
});

// ================================================================================================ events

describe("rules: events", () => {
  describe.each(everyone)("%s", (_who, db) => {
    it("can get one event and list a game's events, for spectating and replay", async () => {
      const one = await allowed(getDoc(doc(db(), "games/g1/events/000002")));
      expect(one.data()?.seq).toBe(2);
      const all = await allowed(getDocs(collection(db(), "games/g1/events")));
      expect(all.size).toBe(3);
      const replay = await allowed(getDocs(query(collection(db(), "games/g1/events"), where("seq", ">", 1), orderBy("seq"), limit(200))));
      expect(replay.docs.map((d) => d.data().seq)).toEqual([2, 3]);
      const none = await allowed(getDocs(collection(db(), "games/doesNotExist/events")));
      expect(none.size).toBe(0);
    });

    it("cannot reach events through a collection-group query (which would sweep every game)", async () => {
      await denied(getDocs(collectionGroup(db(), "events")));
      await denied(getDocs(query(collectionGroup(db(), "events"), where("seq", ">", 0), orderBy("seq"))));
    });

    it("cannot add, change or delete an event", async () => {
      await denied(setDoc(doc(db(), "games/g1/events/000004"), { seq: 4, type: "turn_ended", round: 1, actorId: null, payload: {}, createdAt: NOW }));
      await denied(addDoc(collection(db(), "games/g1/events"), { seq: 4 }));
      await denied(updateDoc(doc(db(), "games/g1/events/000002"), { commentary: "A browser must not write commentary" }));
      await denied(setDoc(doc(db(), "games/g1/events/000002"), { seq: 2, type: "game_over" }));
      await denied(deleteDoc(doc(db(), "games/g1/events/000002")));
    });
  });
});

// ================================================================================================ users

describe("rules: users (a signed-in user and their own profile only)", () => {
  it("lets a user read their own profile", async () => {
    const mine = await allowed(getDoc(doc(signedInAs("alice"), "users/alice")));
    expect(mine.data()?.displayName).toBe("Alice");
  });

  it("lets a user create their own profile: a name of 1 to 40 characters and the server's timestamp", async () => {
    await allowed(setDoc(doc(signedInAs("dave"), "users/dave"), goodProfile()));
    await allowed(setDoc(doc(signedInAs("erin"), "users/erin"), { displayName: "E", createdAt: serverTimestamp() }));
    await allowed(setDoc(doc(signedInAs("fay"), "users/fay"), { displayName: "x".repeat(40), createdAt: serverTimestamp() }));
  });

  it("lets a user change only their own display name", async () => {
    await allowed(updateDoc(doc(signedInAs("alice"), "users/alice"), { displayName: "Alice B." }));
    await allowed(setDoc(doc(signedInAs("alice"), "users/alice"), { displayName: "Alice C.", createdAt: NOW }));
  });

  it.each([
    ["a signed-out visitor", signedOut],
    ["bob (another signed-in user)", () => signedInAs("bob")],
  ] as [string, () => Firestore][])("does not let %s read alice's profile", async (_who, db) => {
    await denied(getDoc(doc(db(), "users/alice")));
  });

  it("does not let anyone list the users, not even a signed-in user", async () => {
    for (const [, db] of everyone) {
      await denied(getDocs(collection(db(), "users")));
      await denied(getDocs(query(collection(db(), "users"), where("displayName", "==", "Alice"))));
    }
    await denied(getDocs(collectionGroup(signedInAs("alice"), "users")));
  });

  it("does not let a signed-out visitor act as another user: no create, no update, no overwrite", async () => {
    await denied(setDoc(doc(signedOut(), "users/zed"), goodProfile()));
    await denied(setDoc(doc(signedOut(), "users/alice"), goodProfile()));
    await denied(updateDoc(doc(signedOut(), "users/alice"), { displayName: "Hijacked" }));
    await denied(deleteDoc(doc(signedOut(), "users/alice")));
  });

  it("does not let a signed-in user write another user's profile", async () => {
    await denied(setDoc(doc(signedInAs("alice"), "users/bob"), goodProfile()));
    await denied(setDoc(doc(signedInAs("alice"), "users/carl"), goodProfile()));
    await denied(updateDoc(doc(signedInAs("bob"), "users/alice"), { displayName: "Hijacked" }));
    await denied(setDoc(doc(signedInAs("bob"), "users/alice"), { displayName: "Hijacked", createdAt: NOW }));
    await denied(deleteDoc(doc(signedInAs("bob"), "users/alice")));
  });

  it("refuses a new profile that is not exactly a name and the server's timestamp", async () => {
    const db = () => signedInAs("dave");
    const refused: [string, Record<string, unknown>][] = [
      ["an extra field", { ...goodProfile(), isAdmin: true }],
      ["a missing timestamp", { displayName: "Dave" }],
      ["a missing name", { createdAt: serverTimestamp() }],
      ["a name of 41 characters", { displayName: "x".repeat(41), createdAt: serverTimestamp() }],
      ["an empty name", { displayName: "", createdAt: serverTimestamp() }],
      ["a name that is a number", { displayName: 12345, createdAt: serverTimestamp() }],
      ["a name that is a list", { displayName: ["Dave"], createdAt: serverTimestamp() }],
      ["a timestamp the browser made up", { displayName: "Dave", createdAt: Timestamp.fromDate(new Date("2020-01-01")) }],
      ["a timestamp that is not a timestamp", { displayName: "Dave", createdAt: "today" }],
      ["an empty profile", {}],
    ];
    for (const [label, data] of refused) await denied(setDoc(doc(db(), "users/dave"), data), label);
  });

  it("refuses an edit that adds a field, changes the join time, or breaks the name rules", async () => {
    const db = () => signedInAs("alice");
    await denied(updateDoc(doc(db(), "users/alice"), { isAdmin: true }));
    await denied(updateDoc(doc(db(), "users/alice"), { createdAt: serverTimestamp() }));
    await denied(updateDoc(doc(db(), "users/alice"), { createdAt: Timestamp.fromDate(new Date("2000-01-01")) }));
    await denied(updateDoc(doc(db(), "users/alice"), { displayName: "x".repeat(41) }));
    await denied(updateDoc(doc(db(), "users/alice"), { displayName: "" }));
    await denied(updateDoc(doc(db(), "users/alice"), { displayName: 7 }));
    await denied(setDoc(doc(db(), "users/alice"), { displayName: "Alice" })); // would drop createdAt
  });

  it("never lets a browser delete a profile, not even its own", async () => {
    await denied(deleteDoc(doc(signedInAs("alice"), "users/alice")));
    await denied(deleteDoc(doc(signedInAs("bob"), "users/alice")));
    await denied(deleteDoc(doc(signedOut(), "users/alice")));
  });
});

// ================================================================================================ everything else

describe("rules: everything else is denied", () => {
  describe.each(everyone)("%s", (_who, db) => {
    it("cannot read, list or write any other collection or a deeper path", async () => {
      for (const path of ["stats/s1", "games/g1/private/p1", "games/g1/events/000001/notes/n1", "secrets/anything", "users/alice/private/x"]) {
        await denied(getDoc(doc(db(), path)), path);
        await denied(setDoc(doc(db(), path), { x: 1 }), path);
        await denied(updateDoc(doc(db(), path), { x: 2 }), path);
        await denied(deleteDoc(doc(db(), path)), path);
      }
      for (const path of ["stats", "games/g1/private", "games/g1/events/000001/notes", "secrets"]) {
        await denied(getDocs(collection(db(), path)), path);
      }
      await denied(getDocs(collectionGroup(db(), "private")));
      await denied(getDocs(collectionGroup(db(), "notes")));
    });
  });
});

// ================================================================================================ the server

describe("rules: the server (Admin SDK) is not affected by them", () => {
  let server: EmulatorConnection;

  beforeEach(async () => {
    server = await connectToEmulator();
  });

  afterEach(async () => {
    await server.close();
  });

  it("reads and writes every collection, including the ones a browser may not touch, while these rules are loaded", async () => {
    const { db } = server;
    await db.collection("countries").doc("ZZ").set({ code: "ZZ" });
    await db.collection("games").doc("g9").set({ ownerUid: "carol" });
    await db.collection("games").doc("g9").collection("events").doc("000001").set({ seq: 1 });
    await db.collection("games").doc("g9").collection("events").doc("000001").update({ commentary: "The server may write commentary." });
    await db.collection("users").doc("carol").set({ displayName: "Carol", createdAt: new Date() });
    await db.collection("stats").doc("anything").set({ fine: true });

    // the server can list what a browser cannot ...
    expect((await db.collection("games").get()).size).toBeGreaterThanOrEqual(2);
    expect((await db.collection("users").get()).size).toBeGreaterThanOrEqual(3);
    expect((await db.collection("games").doc("g9").collection("events").doc("000001").get()).data()?.commentary).toBe("The server may write commentary.");
    // ... and can delete, which no browser can
    await db.collection("games").doc("g9").delete();
    expect((await db.collection("games").doc("g9").get()).exists).toBe(false);
  });

  it("while a browser, at the same moment, is still refused the very same writes", async () => {
    await server.db.collection("games").doc("g9").set({ ownerUid: "carol" });
    await denied(setDoc(doc(signedInAs("carol"), "games/g9"), { ownerUid: "carol", status: "won" }));
    await allowed(getDoc(doc(signedInAs("carol"), "games/g9")));
  });
});
