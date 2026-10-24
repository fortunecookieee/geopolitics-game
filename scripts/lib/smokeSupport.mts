import { Timestamp } from "firebase-admin/firestore";
import type { Firestore } from "firebase-admin/firestore";
import { eventId } from "@/domain/ports";

// TEST SUPPORT FOR THE LIVE SMOKE TEST. It lives in scripts/, never in src/: the app must contain no way to
// delete a game or to plant an event. Both things this class can do are guarded in the same way: it will only
// touch a game whose owner is the smoke-test owner, so it can never reach a real user's game.

/** The one fake owner of every throwaway game. A real Firebase user id is random and can never be this. */
export const SMOKE_OWNER = "smoke-test-do-not-use";
export const SMOKE_OWNER_NAME = "SMOKE TEST (safe to delete)";

/** Firestore's auto-ids: exactly 20 letters and digits. Anything else (a path, a slash) is refused. */
const GAME_ID = /^[A-Za-z0-9]{20}$/;
const BATCH_SIZE = 50;

export class SmokeRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SmokeRefusal";
  }
}

export class SmokeSupport {
  constructor(private readonly db: Firestore) {}

  /** The only way into a game: a plain id, an existing game, and the smoke-test owner. Anything else is refused. */
  private async requireSmokeGame(gameId: string) {
    if (typeof gameId !== "string" || !GAME_ID.test(gameId)) throw new SmokeRefusal(`"${String(gameId)}" is not a game id`);
    const ref = this.db.collection("games").doc(gameId);
    const snap = await ref.get();
    if (!snap.exists) throw new SmokeRefusal(`game ${gameId} does not exist`);
    if (snap.get("ownerUid") !== SMOKE_OWNER) {
      throw new SmokeRefusal(`game ${gameId} does not belong to the smoke-test owner, so it will not be touched`);
    }
    return ref;
  }

  /** Writes a stray event into a smoke game, so a later save of that number collides. */
  async plantStrayEvent(gameId: string, seq: number): Promise<void> {
    const ref = await this.requireSmokeGame(gameId);
    await ref.collection("events").doc(eventId(seq)).create({
      seq,
      type: "turn_ended",
      round: 1,
      actorId: null,
      payload: { stray: true },
      createdAt: Timestamp.now(),
    });
  }

  /** Deletes a smoke game and every event in it. Returns how many events were deleted. */
  async deleteGame(gameId: string): Promise<{ eventsDeleted: number }> {
    const ref = await this.requireSmokeGame(gameId);
    const events = await ref.collection("events").listDocuments();
    for (let i = 0; i < events.length; i += BATCH_SIZE) {
      const batch = this.db.batch();
      for (const event of events.slice(i, i + BATCH_SIZE)) batch.delete(event);
      await batch.commit();
    }
    await ref.delete(); // the game itself goes last, so an interrupted clean-up can be repeated
    return { eventsDeleted: events.length };
  }

  /** The ids of every game owned by the smoke-test owner (left over from an interrupted run, say). */
  async findLeftovers(): Promise<string[]> {
    const snap = await this.db.collection("games").where("ownerUid", "==", SMOKE_OWNER).get();
    return snap.docs.map((d) => d.id).sort();
  }
}
