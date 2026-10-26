import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { afterEach, describe, expect, it } from "vitest";
import { FirestoreCountryRepository, FirestoreEventRepository, FirestoreGameRepository } from "@/data/firestore";
import { InvalidGameDataError } from "@/domain/errors";
import { eventId } from "@/domain/ports";
import { connectToEmulator, type EmulatorConnection } from "../../scripts/lib/emulatorConnection.mts";
import { ManualClock, type RepositoryHarness } from "../contract/harness";
import { describeRepositoryContract } from "../contract/repositoryContract";
import { newGame } from "../helpers/games";

// The SAME repository contract as tests/repositories.memory.test.ts, run against the real Firestore classes
// on the Firestore emulator. Run with `npm run test:emulator`. Nothing here can reach a real project:
// requireEmulator() refuses unless the emulator is on this computer and the project is a demo- project,
// and the connection below uses a throwaway key made on the spot, so it cannot find or use real credentials.

const open: EmulatorConnection[] = [];

afterEach(async () => {
  while (open.length > 0) await open.pop()!.close();
});

/** A connection to the local emulator, starting from an empty database. (It refuses anything else.) */
async function connect() {
  const connection = await connectToEmulator({ clear: true });
  open.push(connection);
  return { db: connection.db };
}

describeRepositoryContract(async (): Promise<RepositoryHarness> => {
  const { db } = await connect();
  const clock = new ManualClock();
  return {
    games: new FirestoreGameRepository(db, { clock: clock.now }),
    events: new FirestoreEventRepository(db),
    countries: new FirestoreCountryRepository(db),
    clock,
    async seedCountries(records) {
      const batch = db.batch();
      for (const record of records) batch.set(db.collection("countries").doc(record.code), record);
      await batch.commit();
    },
    async plantStrayEvent(gameId, seq) {
      await db
        .collection("games")
        .doc(gameId)
        .collection("events")
        .doc(eventId(seq))
        .set({ seq, type: "turn_ended", round: 1, actorId: null, payload: { stray: true }, createdAt: Timestamp.fromDate(clock.now()) });
    },
    async corruptSnapshot(gameId) {
      await db.collection("games").doc(gameId).update({ "snapshot.round": 0 });
    },
    async rawEventIds(gameId) {
      const refs = await db.collection("games").doc(gameId).collection("events").listDocuments();
      return refs.map((r) => r.id).sort();
    },
    async dispose() {},
  };
});

describe("what is really stored in Firestore", () => {
  it("puts documents where docs/data-model.md says they go, with the snapshot in one field", async () => {
    const { db } = await connect();
    const clock = new ManualClock();
    const games = new FirestoreGameRepository(db, { clock: clock.now });
    const game = newGame(1);
    const { record } = await games.create({
      ownerUid: "u1",
      ownerName: "Ada",
      game,
      initialEvents: [{ type: "game_created", round: 1, actorId: null, payload: {} }],
    });

    const doc = (await db.collection("games").doc(record.id).get()).data()!;
    expect(Object.keys(doc).sort()).toEqual(
      [
        "aiCommentaryCalls", "countryNames", "createdAt", "currentPlayerId", "humanCountryCode", "humanCountryName", "humanPlayerId", "npc",
        "lastSeq", "ownerName", "ownerUid", "result", "revision", "round", "snapshot", "status", "updatedAt", "winnerId",
      ].sort(),
    );
    expect(doc.snapshot).toEqual(game.snapshot()); // the snapshot is stored as one map
    expect(doc.result).toBeNull(); // no result until the game ends
    expect(doc.createdAt).toBeInstanceOf(Timestamp);
    const eventDoc = (await db.collection("games").doc(record.id).collection("events").doc("000001").get()).data()!;
    expect(Object.keys(eventDoc).sort()).toEqual(["actorId", "createdAt", "payload", "round", "seq", "type"]);
  });

  it("stores the AI-call counter on the game document, and commentarySource beside the commentary on the event", async () => {
    const { db } = await connect();
    const games = new FirestoreGameRepository(db);
    const events = new FirestoreEventRepository(db);
    const game = newGame(1);
    const { record } = await games.create({
      ownerUid: "u1",
      ownerName: "Ada",
      game,
      initialEvents: [{ type: "game_created", round: 1, actorId: null, payload: {} }],
    });
    expect((await db.collection("games").doc(record.id).get()).get("aiCommentaryCalls")).toBe(0);
    await games.save({
      gameId: record.id,
      expectedRevision: 1,
      game,
      newEvents: [{ type: "turn_ended", round: 1, actorId: "p0", payload: {} }],
      aiCommentaryCalls: 4,
    });
    expect((await db.collection("games").doc(record.id).get()).get("aiCommentaryCalls")).toBe(4);
    await events.attachCommentary(record.id, 2, "Raw stored line.", "ai");
    const eventDoc = (await db.collection("games").doc(record.id).collection("events").doc("000002").get()).data()!;
    expect(eventDoc.commentary).toBe("Raw stored line.");
    expect(eventDoc.commentarySource).toBe("ai");
  });

  it("reads a game saved before the counter existed as 0, and reports an event with an unknown commentarySource", async () => {
    const { db } = await connect();
    const games = new FirestoreGameRepository(db);
    const events = new FirestoreEventRepository(db);
    const { record } = await games.create({
      ownerUid: "u1",
      ownerName: "Ada",
      game: newGame(1),
      initialEvents: [{ type: "game_created", round: 1, actorId: null, payload: {} }],
    });
    await db.collection("games").doc(record.id).update({ aiCommentaryCalls: FieldValue.delete() });
    expect((await games.find(record.id))!.aiCommentaryCalls).toBe(0);
    await db.collection("games").doc(record.id).collection("events").doc("000001").update({ commentary: "Hi", commentarySource: "robot" });
    const error = await events.get(record.id, 1).catch((e) => e);
    expect(error).toBeInstanceOf(InvalidGameDataError);
    expect(error.message).toContain("commentarySource");
    await db.collection("games").doc(record.id).update({ aiCommentaryCalls: -3 });
    expect(await games.find(record.id).catch((e) => e)).toBeInstanceOf(InvalidGameDataError);
  });

  it("reports a stored game document with the wrong shape, naming the document", async () => {
    const { db } = await connect();
    const games = new FirestoreGameRepository(db);
    await db.collection("games").doc("badDoc").set({ ownerUid: "u1", revision: "not a number" });
    const error = await games.find("badDoc").catch((e) => e);
    expect(error).toBeInstanceOf(InvalidGameDataError);
    expect(error.message).toContain("games/badDoc");
  });
});
