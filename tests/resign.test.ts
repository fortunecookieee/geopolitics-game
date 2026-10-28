import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createGame } from "@/app/api/games/route";
import { GET as getGame } from "@/app/api/games/[id]/route";
import { POST as attackRoll } from "@/app/api/games/[id]/attack/roll/route";
import { POST as attackStart } from "@/app/api/games/[id]/attack/start/route";
import { POST as resign } from "@/app/api/games/[id]/resign/route";
import { POST as skip } from "@/app/api/games/[id]/skip/route";
import { Game } from "@/domain/Game";
import { GameRuleError } from "@/domain/errors";
import { MAX_IN_PROGRESS_GAMES } from "@/services/limits";
import { api, buildApi, call, setApi, storeGame } from "./helpers/apiHarness";
import { newGame, setSoldiers, tweak } from "./helpers/games";

vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);

// Resign (task 8.13): the owner gives the game up. In newGame(3) the human is p3 (c3, 4 soldiers) and goes first.

beforeEach(() => setApi(buildApi()));

describe("Game.resign", () => {
  it("makes the game lost with no winner, keeps every country as it was, and drops an attack in progress", () => {
    const game = newGame(3);
    game.beginAttack("c3", "c1");
    const before = game.countries();
    game.resign();
    expect(game.status).toBe("lost");
    expect(game.isOver).toBe(true);
    expect(game.winnerId).toBeNull();
    expect(game.resigned).toBe(true);
    expect(game.activeAttack).toBeNull();
    expect(game.countries()).toEqual(before);
  });

  it("is refused once the game is over, and while a defeated country waits to be conquered", () => {
    const over = newGame(3);
    over.resign();
    expect(() => over.resign()).toThrow(GameRuleError);
    const waiting = tweak(newGame(3), (s) => {
      s.hasAttackedThisTurn = true;
      s.activeAttack = { attackerCode: "c3", defenderCode: "c1" };
      setSoldiers(s, "c1", 0);
    });
    expect(() => waiting.resign()).toThrow("Settle the conquest before resigning");
    expect(waiting.status).toBe("in_progress"); // nothing changed
  });

  it("survives a save and a reload, and an ordinary game's snapshot has no 'resigned' key at all", () => {
    expect("resigned" in newGame(3).snapshot()).toBe(false);
    const game = newGame(3);
    game.resign();
    const snap = JSON.parse(JSON.stringify(game.snapshot()));
    expect(snap.resigned).toBe(true);
    const again = Game.fromSnapshot(snap);
    expect(again.resigned).toBe(true);
    expect(again.status).toBe("lost");
    expect(again.snapshot()).toEqual(game.snapshot());
  });

  it("a snapshot cannot claim 'resigned' while in progress, or with a winner", () => {
    const snap = newGame(3).snapshot();
    expect(() => Game.fromSnapshot({ ...snap, resigned: true })).toThrow(/resigned game must be lost/);
    expect(() => Game.fromSnapshot({ ...snap, resigned: true, status: "lost", winnerId: "p3" })).toThrow(/no winner/);
    expect(() => Game.fromSnapshot({ ...snap, resigned: "yes" })).toThrow(/true or false/);
  });
});

describe("POST /api/games/{id}/resign", () => {
  it("ends the game as a lost, resigned game: status, result, events, no more moves", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const done = await call(resign, { id, body: { revision } });
    expect(done.status).toBe(200);
    expect(done.body.game).toMatchObject({ status: "lost", winnerId: null, isHumanTurn: false, activeAttack: null });
    expect(done.body.game.result).toMatchObject({ outcome: "lost", winnerId: null, winnerName: null, resigned: true });
    expect(done.body.events.map((e: { type: string }) => e.type)).toEqual(["player_resigned", "game_over"]);
    expect(done.body.events[0]).toMatchObject({ actorId: "p3", payload: { playerId: "p3" } });
    expect(done.body.events[1].payload).toMatchObject({ status: "lost", winnerId: null, resigned: true });
    const stored = (await api.games.find(id))!;
    expect(stored.status).toBe("lost");
    expect(stored.result?.resigned).toBe(true);
    expect((await call(skip, { id, body: { revision: done.body.revision } })).status).toBe(409);
    expect((await call(resign, { id, body: { revision: done.body.revision } })).status).toBe(409); // twice
  });

  it("works on any turn, including a game left in the middle of an attack", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const rolled = await call(attackRoll, { id, body: { revision: started.body.revision } });
    const done = await call(resign, { id, body: { revision: rolled.body.revision } });
    expect(done.status).toBe(200);
    expect(done.body.game.activeAttack).toBeNull();
    const other = await storeGame(newGame(0)); // an NPC's turn
    expect((await call(resign, { id: other.id, body: { revision: other.revision } })).status).toBe(200);
  });

  it("refuses in the order: visitor 401, stranger 403, missing 404, bad body 400, stale 409, mid-conquest 422; and applies nothing", async () => {
    const { id, revision } = await storeGame(newGame(3));
    expect((await call(resign, { as: "visitor", id, body: { revision } })).status).toBe(401);
    expect((await call(resign, { as: "other", id, body: { revision } })).status).toBe(403);
    expect((await call(resign, { id: "nope", body: { revision } })).status).toBe(404);
    expect((await call(resign, { id, body: {} })).status).toBe(400);
    expect((await call(resign, { id, body: { revision, result: "won" } })).status).toBe(400); // no way to send an outcome
    expect((await call(resign, { id, body: { revision: revision + 1 } })).status).toBe(409);
    const waiting = await storeGame(
      tweak(newGame(3), (s) => {
        s.hasAttackedThisTurn = true;
        s.activeAttack = { attackerCode: "c3", defenderCode: "c1" };
        setSoldiers(s, "c1", 0);
      }),
    );
    const refused = await call(resign, { id: waiting.id, body: { revision: waiting.revision } });
    expect(refused.status).toBe(422);
    expect((await api.games.find(waiting.id))!.status).toBe("in_progress");
    expect((await api.games.find(id))!.status).toBe("in_progress");
  });

  it("a repeated request cannot resign twice: the second is stale or finished", async () => {
    const { id, revision } = await storeGame(newGame(3));
    expect((await call(resign, { id, body: { revision } })).status).toBe(200);
    expect([409]).toContain((await call(resign, { id, body: { revision } })).status);
  });

  it("is public data only: no uid in the view or the events, and a visitor can read the finished game", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const done = await call(resign, { id, body: { revision } });
    expect(JSON.stringify(done.body)).not.toMatch(/owner-uid|ownerUid/);
    const read = await call(getGame, { as: "visitor", method: "GET", id });
    expect(read.body.game.result.resigned).toBe(true);
  });
});

describe("the limit of games in progress", () => {
  it("a resigned game frees its slot", async () => {
    const ids: string[] = [];
    for (let i = 0; i < MAX_IN_PROGRESS_GAMES; i++) ids.push((await call(createGame, { body: { countryCode: "ZA" } })).body.game.id);
    expect((await call(createGame, { body: { countryCode: "ZA" } })).status).toBe(409);
    const rec = (await api.games.find(ids[0]))!;
    expect((await call(resign, { id: ids[0], body: { revision: rec.revision } })).status).toBe(200);
    expect((await call(createGame, { body: { countryCode: "ZA" } })).status).toBe(201);
  });
});
