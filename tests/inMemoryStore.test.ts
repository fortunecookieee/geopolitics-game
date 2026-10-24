import { describe, expect, it } from "vitest";
import { InMemoryEventRepository, InMemoryGameRepository, InMemoryStore, randomAutoId } from "@/data/memory";
import { eventId } from "@/domain/ports";
import type { NewEvent } from "@/domain/ports";
import { ManualClock } from "./contract/harness";
import { newGame } from "./helpers/games";

// Things only the in-memory fake can be asked: crashing in the middle of a save, and handing out copies.

const created = (): NewEvent => ({ type: "game_created", round: 1, actorId: null, payload: {} });
const turn = (n: number): NewEvent => ({ type: "turn_ended", round: 1, actorId: "p0", payload: { n } });

function setup() {
  const store = new InMemoryStore();
  const clock = new ManualClock();
  return { store, clock, games: new InMemoryGameRepository(store, { clock: clock.now }), events: new InMemoryEventRepository(store) };
}

describe("in-memory store: all or nothing", () => {
  it("a crash in the middle of a save changes nothing, and a later save works", async () => {
    const { store, games } = setup();
    const game = newGame();
    const { record } = await games.create({ ownerUid: "u1", ownerName: "Ada", game, initialEvents: [created()] });

    store.crashDuringNextCommit();
    game.endTurn();
    await expect(games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [turn(1), turn(2)] })).rejects.toThrow(/simulated crash/);

    expect(await games.find(record.id)).toEqual(record);
    expect([...store.events.get(record.id)!.keys()]).toEqual([1]);

    const retry = await games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [turn(1), turn(2)] });
    expect(retry.record.revision).toBe(2);
    expect([...store.events.get(record.id)!.keys()]).toEqual([1, 2, 3]);
  });

  it("a crash while creating a game creates nothing", async () => {
    const { store, games } = setup();
    store.crashDuringNextCommit();
    await expect(games.create({ ownerUid: "u1", ownerName: "Ada", game: newGame(), initialEvents: [created()] })).rejects.toThrow(/simulated crash/);
    expect(store.games.size).toBe(0);
    expect(store.events.size).toBe(0);
    expect(await games.listForOwner("u1")).toEqual([]);
  });
});

describe("in-memory store: copies, like a real database", () => {
  it("changing what a repository returned does not change what is stored", async () => {
    const { store, games, events } = setup();
    const out = await games.create({ ownerUid: "u1", ownerName: "Ada", game: newGame(), initialEvents: [created(), turn(1)] });
    out.record.snapshot.round = 99;
    out.record.revision = 99;
    out.events[0].payload.hacked = true;
    const found = (await games.find(out.record.id))!;
    found.ownerUid = "thief";
    const page = await events.listAfter(out.record.id, 0);
    page.events[1].payload.n = 99;

    const stored = store.games.get(out.record.id)!;
    expect(stored.snapshot.round).toBe(1);
    expect(stored.revision).toBe(1);
    expect(stored.ownerUid).toBe("u1");
    expect(store.events.get(out.record.id)!.get(1)!.payload).toEqual({});
    expect(store.events.get(out.record.id)!.get(2)!.payload).toEqual({ n: 1 });
  });

  it("does not keep the Game it was given: later changes to it are not stored", async () => {
    const { games } = setup();
    const game = newGame();
    const { record } = await games.create({ ownerUid: "u1", ownerName: "Ada", game, initialEvents: [created()] });
    game.endTurn();
    expect((await games.load(record.id)).game.currentPlayerId).toBe("p0");
  });
});

describe("randomAutoId", () => {
  it("makes 20-character ids from letters and digits, all different", () => {
    const ids = Array.from({ length: 200 }, randomAutoId);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{20}$/);
    expect(new Set(ids).size).toBe(200);
  });

  it("a game repository can be given its own ids", async () => {
    const store = new InMemoryStore();
    let n = 0;
    const games = new InMemoryGameRepository(store, { newId: () => `game${++n}` });
    expect((await games.create({ ownerUid: "u1", ownerName: "Ada", game: newGame(), initialEvents: [created()] })).record.id).toBe("game1");
    expect(eventId(1)).toBe("000001");
  });
});
