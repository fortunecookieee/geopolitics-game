import { describe, expect, it } from "vitest";
import { AccessError, assertCanPlay } from "@/services/assertCanPlay";

// Task 4.3: the owner-only rule, on its own.

const record = { ownerUid: "owner-uid", status: "in_progress" as const, currentPlayerId: "p3", humanPlayerId: "p3" };
const statusOf = (user: { uid: string }, rec: Parameters<typeof assertCanPlay>[1]) => {
  try {
    assertCanPlay(user, rec);
    return 200;
  } catch (error) {
    return error instanceof AccessError ? error.status : -1;
  }
};

describe("assertCanPlay", () => {
  it("lets the owner play on their turn in a game in progress", () => {
    expect(statusOf({ uid: "owner-uid" }, record)).toBe(200);
  });

  it("a different signed-in user gets 403, whatever state the game is in", () => {
    const other = { uid: "someone-else" };
    expect(statusOf(other, record)).toBe(403);
    expect(statusOf(other, { ...record, status: "won" })).toBe(403); // no hints about the game's state to non-owners
    expect(statusOf(other, { ...record, currentPlayerId: "p1" })).toBe(403);
  });

  it("no such game is 404", () => {
    expect(statusOf({ uid: "owner-uid" }, null)).toBe(404);
    expect(statusOf({ uid: "owner-uid" }, undefined)).toBe(404);
  });

  it("a finished game is 409, won or lost", () => {
    expect(statusOf({ uid: "owner-uid" }, { ...record, status: "won" })).toBe(409);
    expect(statusOf({ uid: "owner-uid" }, { ...record, status: "lost" })).toBe(409);
  });

  it("the wrong turn is 409", () => {
    expect(statusOf({ uid: "owner-uid" }, { ...record, currentPlayerId: "p7" })).toBe(409);
  });

  it("an empty or odd uid never matches, even against an empty or odd owner", () => {
    expect(statusOf({ uid: "" }, { ...record, ownerUid: "" })).toBe(403);
    expect(statusOf({ uid: undefined as unknown as string }, { ...record, ownerUid: undefined as unknown as string })).toBe(403);
    expect(statusOf({ uid: "owner-uid " }, record)).toBe(403); // no trimming or loose matching
    expect(statusOf({ uid: "OWNER-UID" }, record)).toBe(403);
  });

  it("the messages are fixed sentences that name no uid", () => {
    for (const rec of [null, record, { ...record, status: "won" as const }, { ...record, currentPlayerId: "p1" }]) {
      try {
        assertCanPlay({ uid: "intruder-uid" }, rec);
      } catch (error) {
        expect((error as Error).message).not.toMatch(/uid/i);
        expect((error as Error).message).not.toContain("owner-uid");
      }
    }
  });
});
