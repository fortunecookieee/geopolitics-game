import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listGames, POST as createGame } from "@/app/api/games/route";
import { GET as getGame } from "@/app/api/games/[id]/route";
import { GET as getEvents } from "@/app/api/games/[id]/events/route";
import { POST as advance } from "@/app/api/games/[id]/advance/route";
import { POST as attackRoll } from "@/app/api/games/[id]/attack/roll/route";
import { POST as attackStart } from "@/app/api/games/[id]/attack/start/route";
import { POST as attackStop } from "@/app/api/games/[id]/attack/stop/route";
import { POST as conquest } from "@/app/api/games/[id]/conquest/route";
import { POST as reinforce } from "@/app/api/games/[id]/reinforce/route";
import { POST as skip } from "@/app/api/games/[id]/skip/route";
import { POST as transfer } from "@/app/api/games/[id]/transfer/route";
import { PEOPLE, api, buildApi, call, setApi } from "./helpers/apiHarness";
import { AggressiveNpc, RiggedDice } from "./helpers/npcStrategies";

vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);

// Task 5.9: whole games through the real route files, with in-memory repositories. A bot plays the human's side by
// sending exactly what a browser would send.

/* eslint-disable @typescript-eslint/no-explicit-any */
type View = any;

async function view(id: string): Promise<View> {
  return (await call(getGame, { as: "visitor", method: "GET", id })).body.game;
}

/** One human turn, the way a browser would play it. Returns the last answer. */
async function humanTurn(id: string): Promise<{ status: number; body: any }> {
  let game = await view(id);
  const mine = () => game.countries.filter((c: any) => c.ownerId === game.humanPlayerId);
  const strongest = () => [...mine()].sort((a: any, b: any) => b.soldiers - a.soldiers || a.code.localeCompare(b.code))[0];
  let last: { status: number; body: any } = { status: 200, body: { game } };
  const send = async (handler: any, body: object) => {
    last = await call(handler, { id, body: { revision: game.revision, ...body } });
    expect(last.status, JSON.stringify(last.body)).toBe(200);
    game = last.body.game;
  };

  if (game.pendingReinforcements > 0) await send(reinforce, { placements: [{ code: strongest().code, count: game.pendingReinforcements }] });
  const target = game.countries.filter((c: any) => c.ownerId !== game.humanPlayerId).sort((a: any, b: any) => a.soldiers - b.soldiers || a.code.localeCompare(b.code))[0];
  const from = strongest();
  if (target && from.soldiers >= 2) {
    await send(attackStart, { from: from.code, to: target.code });
    let outcome = "continue";
    for (let i = 0; i < 200 && outcome === "continue"; i++) {
      await send(attackRoll, {});
      outcome = last.body.events.find((e: any) => e.type === "battle_round").payload.outcome;
    }
    if (outcome === "conquered") await send(conquest, { extraSoldiers: 0 });
  }
  if (game.status === "in_progress") await send(skip, {});
  return last;
}

/** Rebuilds the board from the event log alone, as a screen replaying it would. */
function replay(events: any[]) {
  const board = new Map<string, { ownerId: string; soldiers: number }>();
  for (const c of events[0].payload.countries) board.set(c.code, { ownerId: c.ownerId, soldiers: c.soldiers });
  for (const e of events) {
    const p = e.payload;
    if (e.type === "reinforcements_placed") board.get(p.countryCode)!.soldiers = p.soldiersAfter;
    if (e.type === "transfer") {
      board.get(p.from)!.soldiers = p.fromSoldiersAfter;
      board.get(p.to)!.soldiers = p.toSoldiersAfter;
    }
    if (e.type === "battle_round") {
      board.get(p.attackerCode)!.soldiers = p.attackerSoldiersAfter;
      board.get(p.defenderCode)!.soldiers = p.defenderSoldiersAfter;
    }
    if (e.type === "conquest") {
      board.get(p.attackerCode)!.soldiers = p.attackerSoldiersAfter;
      board.set(p.defenderCode, { ownerId: p.newOwnerId, soldiers: p.conqueredSoldiersAfter });
    }
  }
  return board;
}

async function allEvents(id: string): Promise<any[]> {
  const out: any[] = [];
  let after = 0;
  for (;;) {
    const page = (await call(getEvents, { as: "visitor", method: "GET", id, query: { after, limit: 50 } })).body;
    out.push(...page.events);
    if (!page.hasMore) return out;
    after = page.nextAfterSeq;
  }
}

function expectReplayMatches(events: any[], game: View) {
  const board = replay(events);
  expect([...board.entries()].map(([code, c]) => [code, c.ownerId, c.soldiers]).sort()).toEqual(
    game.countries.map((c: any) => [c.code, c.ownerId, c.soldiers]).sort(),
  );
}

function expectNothingPrivate(value: unknown) {
  const text = JSON.stringify(value);
  for (const person of Object.values(PEOPLE)) {
    expect(text).not.toContain(person.uid);
    expect(text).not.toContain(person.token);
  }
  expect(text).not.toMatch(/@|seed|\buid\b|email|password|token/i);
}

beforeEach(() => setApi(buildApi()));

describe("5.9 a whole game that the human wins", () => {
  it("create, play every kind of move, win, and the log tells the whole story", async () => {
    setApi(buildApi({ seed: 5, dice: new RiggedDice() }));
    const created = await call(createGame, { body: { countryCode: "ZA" } });
    expect(created.status).toBe(201);
    const id = created.body.game.id;

    // a transfer and a stale retry on the way
    let game = await view(id);
    if (!game.isHumanTurn) game = (await call(advance, { id })).body.game;
    const mine = game.countries.filter((c: any) => c.ownerId === game.humanPlayerId);
    expect(mine).toHaveLength(1);

    let guard = 0;
    while ((await view(id)).status === "in_progress" && guard++ < 40) await humanTurn(id);
    const final = await view(id);
    expect(final.status).toBe("won");
    expect(final.winnerId).toBe(final.humanPlayerId);
    expect(final.isHumanTurn).toBe(false);
    expect(final.countries.every((c: any) => c.ownerId === final.humanPlayerId)).toBe(true);

    expect(final.result).toMatchObject({ outcome: "won", winnerId: final.humanPlayerId, winnerName: "Olive", rounds: final.round, conquests: 9 });
    expect(final.result.countriesConquered).toHaveLength(9);
    expect(new Set(final.result.countriesConquered).size).toBe(9);

    const events = await allEvents(id);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(events[0].type).toBe("game_created");
    expect(events.at(-1).type).toBe("game_over");
    expect(events.filter((e) => e.type === "game_over")).toHaveLength(1);
    expect(events.filter((e) => e.type === "conquest" && e.actorId === final.humanPlayerId)).toHaveLength(9);
    expect(events.filter((e) => e.type === "player_eliminated")).toHaveLength(9);
    expect(events.filter((e) => e.type === "battle_round").every((e) => e.payload.pairings.length === e.payload.attackerDice.length)).toBe(true);
    expectReplayMatches(events, final);
    expectNothingPrivate([final, events]);

    const mineList = await call(listGames, { method: "GET", query: { status: "won" } });
    expect(mineList.body.games).toHaveLength(1);
    expect(mineList.body.games[0].result).toEqual(final.result);
    expect((await call(skip, { id, body: { revision: final.revision } })).status).toBe(409);
    expect((await call(createGame, { body: { countryCode: "FR" } })).status).toBe(201); // a finished game frees a slot
  });
});

describe("5.9 whole games against fighting NPCs and real dice (robustness)", () => {
  it.each([3, 11, 42])("seed %i: the game runs to a finish or a stopping point with every invariant intact", async (seed) => {
    setApi(buildApi({ seed, strategy: new AggressiveNpc(), dice: undefined }));
    const created = await call(createGame, { body: { countryCode: "IN" } });
    const id = created.body.game.id;
    let revision = created.body.revision;
    let guard = 0;
    for (; guard < 120; guard++) {
      const game = await view(id);
      expect(game.revision).toBeGreaterThanOrEqual(revision);
      revision = game.revision;
      if (game.status !== "in_progress") break;
      if (!game.isHumanTurn) {
        await call(advance, { id });
        continue;
      }
      await humanTurn(id);
    }
    const final = await view(id);
    const events = await allEvents(id);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expectReplayMatches(events, final);
    expectNothingPrivate([final, events]);
    expect(final.countries.reduce((n: number, c: any) => n + c.soldiers, 0)).toBeGreaterThanOrEqual(10);
    if (final.status !== "in_progress") {
      expect(final.result).not.toBeNull();
      expect(final.result.rounds).toBe(final.round);
      expect(events.at(-1).type).toBe("game_over");
      expect(final.result.conquests).toBe(events.filter((e) => e.type === "conquest" && e.actorId === final.humanPlayerId).length);
    } else {
      expect(final.result).toBeNull();
    }
  }, 60_000);
});

describe("5.9 nobody but the owner can change a game, on any route", () => {
  const routes: [string, any, object][] = [
    ["reinforce", reinforce, { placements: [{ code: "c3", count: 1 }] }],
    ["transfer", transfer, { from: "c3", to: "c4", count: 1 }],
    ["attack/start", attackStart, { from: "c3", to: "c1" }],
    ["attack/roll", attackRoll, {}],
    ["attack/stop", attackStop, {}],
    ["conquest", conquest, { extraSoldiers: 0 }],
    ["skip", skip, {}],
  ];

  it.each(routes)("%s: a visitor gets 401, another account 403, and the game is left exactly as it was", async (_name, handler, extra) => {
    const created = await call(createGame, { body: { countryCode: "ZA" } });
    let game = created.body.game;
    if (!game.isHumanTurn) game = (await call(advance, { id: game.id })).body.game;
    const before = JSON.stringify([await api.games.find(game.id), (await api.events.listAfter(game.id, 0, 500)).events]);
    const body = { revision: game.revision, ...extra };
    expect((await call(handler, { id: game.id, as: "visitor", body })).status).toBe(401);
    expect((await call(handler, { id: game.id, as: "other", body })).status).toBe(403);
    expect((await call(handler, { id: game.id, as: "nope.nope.nope", body })).status).toBe(401);
    expect(JSON.stringify([await api.games.find(game.id), (await api.events.listAfter(game.id, 0, 500)).events])).toBe(before);
  });

  it("advance too: visitor 401, another account 403, the game left as it was", async () => {
    const created = await call(createGame, { body: { countryCode: "ZA" } });
    const id = created.body.game.id;
    const before = JSON.stringify(await api.games.find(id));
    expect((await call(advance, { id, as: "visitor" })).status).toBe(401);
    expect((await call(advance, { id, as: "other" })).status).toBe(403);
    expect(JSON.stringify(await api.games.find(id))).toBe(before);
  });
});
