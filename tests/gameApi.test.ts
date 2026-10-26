import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listGames, POST as createGame } from "@/app/api/games/route";
import { GET as getGame } from "@/app/api/games/[id]/route";
import { GET as getEvents } from "@/app/api/games/[id]/events/route";
import { POST as reinforce } from "@/app/api/games/[id]/reinforce/route";
import { POST as transfer } from "@/app/api/games/[id]/transfer/route";
import { MAX_IN_PROGRESS_GAMES } from "@/services/limits";
import { PEOPLE, api, buildApi, call, humanFirstSeed, setApi, storeGame } from "./helpers/apiHarness";
import { newGame, setSoldiers, tweak } from "./helpers/games";

vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);

// Tasks 5.1 to 5.4, called through the real route files: create, read, reinforce, transfer.

let seed = 1;
beforeAll(async () => {
  seed = await humanFirstSeed();
});
beforeEach(() => setApi(buildApi({ seed })));

/** A game in round 2 where the human (p3) is to move with 2 reinforcements to place. */
const round2 = () =>
  tweak(newGame(3), (s) => {
    s.round = 2;
    s.pendingReinforcements = 2;
  });

describe("5.1 POST /api/games", () => {
  it("a visitor gets 401 and nothing is created", async () => {
    const r = await call(createGame, { as: "visitor", body: { countryCode: "ZA" } });
    expect(r.status).toBe(401);
    expect(api.store.games.size).toBe(0);
  });

  it("creates a game: the chosen country plus nine different others, each with its soldier value, one human", async () => {
    const r = await call(createGame, { body: { countryCode: "ZA" } });
    expect(r.status).toBe(201);
    const game = r.body.game;
    expect(game.countries).toHaveLength(10);
    expect(new Set(game.countries.map((c: { code: string }) => c.code)).size).toBe(10);
    expect(game.players.filter((p: { isHuman: boolean }) => p.isHuman)).toHaveLength(1);
    const human = game.players.find((p: { isHuman: boolean }) => p.isHuman);
    expect(game.humanPlayerId).toBe(human.id);
    const mine = game.countries.find((c: { ownerId: string }) => c.ownerId === human.id);
    expect(mine.code).toBe("ZA");
    for (const c of game.countries) expect(c.soldiers).toBe(c.soldierValue);
    expect(game.round).toBe(1);
    expect(game.status).toBe("in_progress");
    expect(game.revision).toBe(1);
  });

  it("saves the setup events: game_created then turn_started, with game-internal ids", async () => {
    const r = await call(createGame, { body: { countryCode: "za" } }); // lower case is fine
    expect(r.status).toBe(201);
    expect(r.body.events.map((e: { type: string }) => e.type)).toEqual(["game_created", "turn_started"]);
    const stored = await api.events.listAfter(r.body.game.id, 0);
    expect(stored.events.map((e) => e.seq)).toEqual([1, 2]);
    for (const player of r.body.events[0].payload.players) expect(player.id).toMatch(/^p\d$/);
  });

  it("the owner's display name comes from the verified token, never the request, and is never an email", async () => {
    const r = await call(createGame, { body: { countryCode: "ZA" } });
    expect(r.body.game.ownerName).toBe("Olive");
    const human = r.body.game.players.find((p: { isHuman: boolean }) => p.isHuman);
    expect(human.name).toBe("Olive");
    const sneaky = await call(createGame, { as: "other", body: { countryCode: "ZA", ownerName: "Evil", displayName: "Evil", ownerUid: "owner-uid" } });
    expect(sneaky.status).toBe(400); // unknown fields are refused, not quietly ignored
  });

  it("keeps every uid, email and random seed out of the game, the events and the response", async () => {
    const r = await call(createGame, { body: { countryCode: "ZA" } });
    const record = await api.games.find(r.body.game.id);
    const everything = JSON.stringify({ response: r.body, events: (await api.events.listAfter(r.body.game.id, 0)).events, snapshot: record!.snapshot });
    expect(everything).not.toContain(PEOPLE.owner.uid);
    expect(everything).not.toMatch(/@|seed|uid|email|token/i);
    expect(record!.ownerUid).toBe(PEOPLE.owner.uid); // the only place the uid lives
  });

  it("refuses an unknown country, a missing or odd body, and an oversized body", async () => {
    expect((await call(createGame, { body: { countryCode: "ZZ" } })).status).toBe(400);
    expect((await call(createGame, { body: {} })).status).toBe(400);
    expect((await call(createGame, { body: { countryCode: 5 } })).status).toBe(400);
    expect((await call(createGame, { rawBody: "not json" })).status).toBe(400);
    expect((await call(createGame, { rawBody: JSON.stringify({ countryCode: "ZA", pad: "x".repeat(20_000) }) })).status).toBe(413);
    expect(api.store.games.size).toBe(0);
  });

  it(`stops at ${MAX_IN_PROGRESS_GAMES} games in progress with a clear message, and only for that user`, async () => {
    for (let i = 0; i < MAX_IN_PROGRESS_GAMES; i++) expect((await call(createGame, { body: { countryCode: "ZA" } })).status).toBe(201);
    const refused = await call(createGame, { body: { countryCode: "ZA" } });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("too_many_games");
    expect(refused.body.message).toBe("You already have 10 games in progress. Finish or win one before starting another.");
    expect([...api.store.games.values()].filter((g) => g.ownerUid === PEOPLE.owner.uid)).toHaveLength(MAX_IN_PROGRESS_GAMES);
    expect((await call(createGame, { as: "other", body: { countryCode: "ZA" } })).status).toBe(201);
  });

  it("a game that has ended no longer counts towards the limit", async () => {
    for (let i = 0; i < MAX_IN_PROGRESS_GAMES; i++) await call(createGame, { body: { countryCode: "ZA" } });
    const one = [...api.store.games.values()][0];
    one.status = "won"; // as if it had ended
    expect((await call(createGame, { body: { countryCode: "ZA" } })).status).toBe(201);
  });
});

describe("5.2 reading games", () => {
  it("lists only the caller's games, and a visitor gets 401", async () => {
    await call(createGame, { body: { countryCode: "ZA" } });
    await call(createGame, { body: { countryCode: "FR" } });
    await call(createGame, { as: "other", body: { countryCode: "BR" } });
    const mine = await call(listGames, { method: "GET" });
    expect(mine.body.games).toHaveLength(2);
    expect((await call(listGames, { as: "other", method: "GET" })).body.games).toHaveLength(1);
    expect((await call(listGames, { as: "visitor", method: "GET" })).status).toBe(401);
  });

  it("filters by status, searches by any country name, and sorts by date", async () => {
    const a = await call(createGame, { body: { countryCode: "ZA" } });
    const b = await call(createGame, { body: { countryCode: "FR" } });
    api.store.games.get(a.body.game.id)!.status = "won";
    api.store.games.get(a.body.game.id)!.createdAt = new Date("2026-01-01");
    api.store.games.get(b.body.game.id)!.createdAt = new Date("2026-02-01");

    const ids = async (query: Record<string, string>) => (await call(listGames, { method: "GET", query })).body.games.map((g: { id: string }) => g.id);
    expect(await ids({ status: "won" })).toEqual([a.body.game.id]);
    expect(await ids({ status: "in_progress" })).toEqual([b.body.game.id]);
    expect(await ids({ status: "lost" })).toEqual([]);
    expect(await ids({})).toEqual([b.body.game.id, a.body.game.id]); // newest first
    expect(await ids({ sort: "oldest" })).toEqual([a.body.game.id, b.body.game.id]);
    expect(await ids({ search: "south africa" })).toEqual([a.body.game.id]);
    expect(await ids({ search: "FRAN" })).toEqual([b.body.game.id]);
    const otherCountry = b.body.game.countries.find((c: { code: string }) => c.code !== "FR").name;
    expect(await ids({ search: otherCountry.slice(0, 5) })).toContain(b.body.game.id); // any of the ten countries
    expect(await ids({ search: "no such country xyz" })).toEqual([]);
  });

  it("rejects odd query values and unknown parameters", async () => {
    expect((await call(listGames, { method: "GET", query: { status: "bogus" } })).status).toBe(400);
    expect((await call(listGames, { method: "GET", query: { owner: "other-uid" } })).status).toBe(400);
    expect((await call(listGames, { method: "GET", query: { sort: "sideways" } })).status).toBe(400);
  });

  it("anyone with the link can read a game and its events: no token, and no uid in the answer", async () => {
    const made = await call(createGame, { body: { countryCode: "ZA" } });
    const id = made.body.game.id;
    const view = await call(getGame, { as: "visitor", method: "GET", id });
    expect(view.status).toBe(200);
    expect(view.body.game.id).toBe(id);
    expect(JSON.stringify(view.body)).not.toContain(PEOPLE.owner.uid);
    expect(view.body.game.ownerUid).toBeUndefined();
    const events = await call(getEvents, { as: "visitor", method: "GET", id, query: { after: 1 } });
    expect(events.status).toBe(200);
    expect(events.body.events.map((e: { seq: number }) => e.seq)).toEqual([2]);
    expect(events.body.hasMore).toBe(false);
  });

  it("an unknown game is a 404 for both reads, and a bad events query a 400", async () => {
    expect((await call(getGame, { as: "visitor", method: "GET", id: "nope" })).status).toBe(404);
    expect((await call(getEvents, { as: "visitor", method: "GET", id: "nope" })).status).toBe(404);
    const made = await call(createGame, { body: { countryCode: "ZA" } });
    expect((await call(getEvents, { method: "GET", id: made.body.game.id, query: { after: -1 } })).status).toBe(400);
    expect((await call(getEvents, { method: "GET", id: made.body.game.id, query: { limit: 0 } })).status).toBe(400);
  });
});

describe("5.3 POST /api/games/{id}/reinforce", () => {
  it("places reinforcements, writes an event for each, and moves the revision on", async () => {
    const { id, revision } = await storeGame(round2());
    const r = await call(reinforce, { id, body: { revision, placements: [{ code: "c3", count: 1 }, { code: "c3", count: 1 }] } });
    expect(r.status).toBe(200);
    expect(r.body.game.countries.find((c: { code: string }) => c.code === "c3").soldiers).toBe(6);
    expect(r.body.game.pendingReinforcements).toBe(0);
    expect(r.body.events.map((e: { type: string }) => e.type)).toEqual(["reinforcements_placed", "reinforcements_placed"]);
    expect(r.body.events[1].payload).toMatchObject({ countryCode: "c3", count: 1, soldiersAfter: 6, remaining: 0 });
    expect(r.body.revision).toBe(revision + 1);
  });

  it("a stale revision is 409, applies nothing, and a retried request cannot act twice", async () => {
    const { id, revision } = await storeGame(round2());
    const body = { revision, placements: [{ code: "c3", count: 2 }] };
    expect((await call(reinforce, { id, body })).status).toBe(200);
    const retry = await call(reinforce, { id, body });
    expect(retry.status).toBe(409);
    expect(retry.body).toMatchObject({ error: "stale_revision", revision: revision + 1 });
    const stored = (await api.games.find(id))!;
    expect(stored.revision).toBe(revision + 1);
    expect(stored.snapshot.countries.find((c) => c.code === "c3")!.soldiers).toBe(6); // 4 + 2, not 4 + 4
    expect(await api.store.events.get(id)!.size).toBe(2); // game_created + the one placement
  });

  it("refuses too many, an unknown or foreign country, and applies none of a bad batch", async () => {
    const { id, revision } = await storeGame(round2());
    const tooMany = await call(reinforce, { id, body: { revision, placements: [{ code: "c3", count: 1 }, { code: "c3", count: 5 }] } });
    expect(tooMany.status).toBe(422);
    expect((await call(reinforce, { id, body: { revision, placements: [{ code: "c1", count: 1 }] } })).status).toBe(422); // not theirs
    expect((await call(reinforce, { id, body: { revision, placements: [{ code: "zz", count: 1 }] } })).status).toBe(422);
    const stored = (await api.games.find(id))!;
    expect(stored.revision).toBe(revision); // nothing was applied, not even the valid first placement
    expect(stored.snapshot.pendingReinforcements).toBe(2);
  });

  it("nothing to place in round 1", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const r = await call(reinforce, { id, body: { revision, placements: [{ code: "c3", count: 1 }] } });
    expect(r.status).toBe(422);
  });

  it("rejects a visitor (401), a stranger (403), a wrong turn (409), a bad body (400), and applies nothing", async () => {
    const mine = await storeGame(round2());
    const body = { revision: mine.revision, placements: [{ code: "c3", count: 1 }] };
    expect((await call(reinforce, { id: mine.id, as: "visitor", body })).status).toBe(401);
    expect((await call(reinforce, { id: mine.id, as: "other", body })).status).toBe(403);
    expect((await call(reinforce, { id: "nope", body })).status).toBe(404);
    const npcTurn = await storeGame(round2().snapshot().currentSeat === 3 ? tweak(round2(), (s) => (s.currentSeat = 5)) : round2());
    expect((await call(reinforce, { id: npcTurn.id, body: { ...body, revision: npcTurn.revision } })).status).toBe(409);
    for (const bad of [{}, { revision: 1 }, { revision: 0, placements: body.placements }, { ...body, placements: [] }, { ...body, uid: "x" }, { ...body, placements: [{ code: "c3", count: 0 }] }, { ...body, placements: [{ code: "c3", count: 1.5 }] }]) {
      expect((await call(reinforce, { id: mine.id, body: bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await api.games.find(mine.id))!.revision).toBe(mine.revision);
  });
});

describe("defence in depth: the service refuses even if a route forgot to", () => {
  it("a stranger, a wrong turn and a finished game are refused by the service itself", async () => {
    const mine = await storeGame(round2());
    const input = { revision: mine.revision, placements: [{ code: "c3", count: 1 }] };
    const user = (uid: string) => ({ uid, displayName: "X" });
    const game = api.services.game;
    await expect(game.reinforce(user("intruder"), mine, input)).rejects.toMatchObject({ status: 403 });
    await expect(game.reinforce(user(PEOPLE.owner.uid), { ...mine, currentPlayerId: "p5" }, input)).rejects.toMatchObject({ status: 409 });
    await expect(game.reinforce(user(PEOPLE.owner.uid), { ...mine, status: "won" }, input)).rejects.toMatchObject({ status: 409 });
    expect((await api.games.find(mine.id))!.revision).toBe(mine.revision);
  });
});

describe("5.4 POST /api/games/{id}/transfer", () => {
  const owned = () =>
    tweak(newGame(3), (s) => {
      s.countries.find((c) => c.code === "c5")!.ownerId = "p3";
      setSoldiers(s, "c3", 5);
      setSoldiers(s, "c5", 2);
    });

  it("moves soldiers between the player's own countries, leaving at least one behind, and records it", async () => {
    const { id, revision } = await storeGame(owned());
    const r = await call(transfer, { id, body: { revision, from: "c3", to: "c5", count: 3 } });
    expect(r.status).toBe(200);
    const soldiers = (code: string) => r.body.game.countries.find((c: { code: string }) => c.code === code).soldiers;
    expect([soldiers("c3"), soldiers("c5")]).toEqual([2, 5]);
    expect(r.body.events).toHaveLength(1);
    expect(r.body.events[0]).toMatchObject({ type: "transfer", payload: { from: "c3", to: "c5", count: 3, fromSoldiersAfter: 2, toSoldiersAfter: 5 } });
  });

  it("refuses leaving no one behind, the same country, a country that is not theirs, and an attack in progress", async () => {
    const { id, revision } = await storeGame(owned());
    expect((await call(transfer, { id, body: { revision, from: "c3", to: "c5", count: 5 } })).status).toBe(422);
    expect((await call(transfer, { id, body: { revision, from: "c3", to: "c3", count: 1 } })).status).toBe(422);
    expect((await call(transfer, { id, body: { revision, from: "c3", to: "c1", count: 1 } })).status).toBe(422);
    expect((await call(transfer, { id, body: { revision, from: "c1", to: "c3", count: 1 } })).status).toBe(422);
    expect((await api.games.find(id))!.revision).toBe(revision);

    const mid = await storeGame(tweak(owned(), (s) => ((s.hasAttackedThisTurn = true), (s.activeAttack = { attackerCode: "c3", defenderCode: "c1" }))));
    const r = await call(transfer, { id: mid.id, body: { revision: mid.revision, from: "c3", to: "c5", count: 1 } });
    expect(r.status).toBe(422);
    expect(r.body.message).toMatch(/attack is in progress/);
  });

  it("the same request twice moves soldiers once; the second is a 409", async () => {
    const { id, revision } = await storeGame(owned());
    const body = { revision, from: "c3", to: "c5", count: 2 };
    expect((await call(transfer, { id, body })).status).toBe(200);
    expect((await call(transfer, { id, body })).status).toBe(409);
    const stored = (await api.games.find(id))!;
    expect(stored.snapshot.countries.find((c) => c.code === "c5")!.soldiers).toBe(4);
  });

  it("guards: visitor 401, stranger 403, finished game 409, odd bodies 400", async () => {
    const { id, revision } = await storeGame(owned());
    const body = { revision, from: "c3", to: "c5", count: 1 };
    expect((await call(transfer, { id, as: "visitor", body })).status).toBe(401);
    expect((await call(transfer, { id, as: "third", body })).status).toBe(403);
    for (const bad of [{ ...body, count: -1 }, { ...body, from: "" }, { revision }, { ...body, extra: 1 }]) {
      expect((await call(transfer, { id, body: bad })).status).toBe(400);
    }
    api.store.games.get(id)!.status = "won";
    expect((await call(transfer, { id, body })).status).toBe(409);
  });
});
