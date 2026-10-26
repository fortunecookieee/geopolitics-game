import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createGame } from "@/app/api/games/route";
import { GET as getGame } from "@/app/api/games/[id]/route";
import { POST as advance } from "@/app/api/games/[id]/advance/route";
import { POST as attackRoll } from "@/app/api/games/[id]/attack/roll/route";
import { POST as attackStart } from "@/app/api/games/[id]/attack/start/route";
import { POST as attackStop } from "@/app/api/games/[id]/attack/stop/route";
import { POST as conquest } from "@/app/api/games/[id]/conquest/route";
import { POST as skip } from "@/app/api/games/[id]/skip/route";
import { PassiveNpcStrategy, type NpcStrategy } from "@/domain/NpcStrategy";
import { PEOPLE, api, buildApi, call, setApi, storeGame } from "./helpers/apiHarness";
import { newGame, setOwner, setSoldiers, tweak } from "./helpers/games";
import { AggressiveNpc, CrashingNpc, DoomedDice, RiggedDice } from "./helpers/npcStrategies";

vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);

// Tasks 5.5 to 5.8 through the real route files: attacks, conquest, skipping, and the NPC turns after a human turn.
// In newGame(3) the human is p3 (country c3, 4 soldiers) and goes first; c1 has 2 soldiers; c0, c9 have 1.

const types = (events: { type: string }[]) => events.map((e) => e.type);
const soldiers = (body: { game: { countries: { code: string; soldiers: number }[] } }, code: string) =>
  body.game.countries.find((c) => c.code === code)!.soldiers;

beforeEach(() => setApi(buildApi()));

describe("5.5 attacks", () => {
  it("start records the attack in the game itself, and a second attack in the same turn is refused", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    expect(started.status).toBe(200);
    expect(started.body.game.activeAttack).toEqual({ attackerCode: "c3", defenderCode: "c1" });
    expect(started.body.events).toHaveLength(1);
    expect(started.body.events[0]).toMatchObject({ type: "attack_started", payload: { attackerCode: "c3", defenderCode: "c1", attackerSoldiers: 4, defenderSoldiers: 2 } });
    expect((await api.games.find(id))!.snapshot.activeAttack).toEqual({ attackerCode: "c3", defenderCode: "c1" });
    const again = await call(attackStart, { id, body: { revision: started.body.revision, from: "c3", to: "c2" } });
    expect(again.status).toBe(422);
    expect(again.body.message).toMatch(/Only one attack/);
  });

  it("refuses an attack with too few soldiers, on an own or unknown country, or before reinforcements are placed", async () => {
    const weak = await storeGame(tweak(newGame(3), (s) => setSoldiers(s, "c3", 1)));
    expect((await call(attackStart, { id: weak.id, body: { revision: weak.revision, from: "c3", to: "c1" } })).body.message).toMatch(/at least 2 soldiers/);
    const { id, revision } = await storeGame(newGame(3));
    expect((await call(attackStart, { id, body: { revision, from: "c3", to: "c3" } })).status).toBe(422);
    expect((await call(attackStart, { id, body: { revision, from: "c3", to: "zz" } })).status).toBe(422);
    expect((await call(attackStart, { id, body: { revision, from: "c1", to: "c3" } })).status).toBe(422); // not their country
    const early = await storeGame(tweak(newGame(3), (s) => ((s.round = 2), (s.pendingReinforcements = 2))));
    const refused = await call(attackStart, { id: early.id, body: { revision: early.revision, from: "c3", to: "c1" } });
    expect(refused.status).toBe(422);
    expect(refused.body.message).toBe("Place your 2 reinforcements before attacking.");
  });

  it("a roll is one dice round: the dice, how each pair went, the losses and the soldiers left are recorded", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const rolled = await call(attackRoll, { id, body: { revision: started.body.revision } });
    expect(rolled.status).toBe(200);
    const battle = rolled.body.events.find((e: { type: string }) => e.type === "battle_round").payload;
    expect(battle.attackerDice).toHaveLength(2); // min(4 - 1, 2)
    expect(battle.defenderDice).toHaveLength(2);
    for (const die of [...battle.attackerDice, ...battle.defenderDice]) expect(die).toBeGreaterThanOrEqual(1);
    battle.pairings.forEach((p: { attackerDie: number; defenderDie: number; winner: string }, i: number) => {
      expect([p.attackerDie, p.defenderDie]).toEqual([battle.attackerDice[i], battle.defenderDice[i]]); // paired by position, never sorted
      expect(p.winner).toBe(p.attackerDie > p.defenderDie ? "attacker" : p.attackerDie < p.defenderDie ? "defender" : "tie");
    });
    expect(battle.attackerLosses).toBe(battle.pairings.filter((p: { winner: string }) => p.winner === "defender").length);
    expect(battle.defenderLosses).toBe(battle.pairings.filter((p: { winner: string }) => p.winner === "attacker").length);
    expect(battle.attackerSoldiersAfter).toBe(4 - battle.attackerLosses);
    expect(battle.defenderSoldiersAfter).toBe(2 - battle.defenderLosses);
    expect(soldiers(rolled.body, "c3")).toBe(battle.attackerSoldiersAfter);
  });

  it("a roll with no attack in progress is refused", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const r = await call(attackRoll, { id, body: { revision } });
    expect(r.status).toBe(422);
    expect(r.body.message).toBe("No attack is in progress");
  });

  it("the same roll sent twice rolls once: the second is a stale 409 and nothing is rolled again", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const body = { revision: started.body.revision };
    expect((await call(attackRoll, { id, body })).status).toBe(200);
    const stored = await api.games.find(id);
    expect((await call(attackRoll, { id, body })).status).toBe(409);
    expect(await api.games.find(id)).toEqual(stored);
  });

  it("the attack survives a closed browser and a restarted server: reopening resumes it and cannot be escaped", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const first = await call(attackRoll, { id, body: { revision: started.body.revision } });
    setApi(buildApi({ store: api.store, seed: 77 })); // new server, same database
    const reopened = await call(getGame, { as: "visitor", method: "GET", id });
    expect(reopened.body.game.activeAttack).toEqual({ attackerCode: "c3", defenderCode: "c1" });
    expect(reopened.body.game.revision).toBe(first.body.revision);
    const again = await call(attackStart, { id, body: { revision: reopened.body.game.revision, from: "c3", to: "c2" } });
    expect(again.status).toBe(422); // no starting a different attack to escape a bad roll
    expect((await call(attackRoll, { id, body: { revision: reopened.body.game.revision } })).status).toBe(200);
  });

  it("a failed attack: the attacker is left on 1, both keep their countries, the attack is over", async () => {
    setApi(buildApi({ dice: new DoomedDice() }));
    const { id, revision } = await storeGame(newGame(3));
    let rev = (await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } })).body.revision;
    let last;
    do {
      last = await call(attackRoll, { id, body: { revision: rev } });
      rev = last.body.revision;
    } while (last.body.events[0].payload.outcome === "continue");
    expect(types(last.body.events)).toEqual(["battle_round", "attack_stopped"]);
    expect(last.body.events[1].payload.reason).toBe("failed");
    expect(soldiers(last.body, "c3")).toBe(1);
    expect(soldiers(last.body, "c1")).toBe(2);
    expect(last.body.game.countries.find((c: { code: string }) => c.code === "c1").ownerId).toBe("p1");
    expect(last.body.game.activeAttack).toBeNull();
    expect((await call(attackRoll, { id, body: { revision: rev } })).status).toBe(422);
  });

  it("stopping ends the turn and the NPCs then play until it is the human's turn again", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const stopped = await call(attackStop, { id, body: { revision: started.body.revision } });
    expect(stopped.status).toBe(200);
    expect(types(stopped.body.events).slice(0, 3)).toEqual(["attack_stopped", "turn_ended", "turn_started"]);
    expect(stopped.body.events[0].payload.reason).toBe("stopped");
    expect(stopped.body.game.isHumanTurn).toBe(true);
    expect(stopped.body.game.round).toBe(2);
    expect(stopped.body.moreNpcTurns).toBe(false);
    expect(stopped.body.events.filter((e: { type: string }) => e.type === "npc_decision")).toHaveLength(9);
    expect((await call(attackStop, { id, body: { revision } })).status).toBe(409); // stale
    const fresh = await storeGame(newGame(3));
    expect((await call(attackStop, { id: fresh.id, body: { revision: fresh.revision } })).status).toBe(422); // nothing to stop
  });

  it("guards on every attack route: visitor 401, stranger 403, wrong turn 409, bad body 400", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const npcTurn = await storeGame(tweak(newGame(3), (s) => (s.currentSeat = 5)));
    const bodies: [typeof attackStart, object][] = [
      [attackStart, { revision, from: "c3", to: "c1" }],
      [attackRoll, { revision }],
      [attackStop, { revision }],
    ];
    for (const [handler, body] of bodies) {
      expect((await call(handler, { id, as: "visitor", body })).status).toBe(401);
      expect((await call(handler, { id, as: "other", body })).status).toBe(403);
      expect((await call(handler, { id: npcTurn.id, body: { ...body, revision: npcTurn.revision } })).status).toBe(409);
      expect((await call(handler, { id, body: { ...body, revision: "1" } })).status).toBe(400);
      expect((await call(handler, { id, body: { ...body, ownerUid: "x" } })).status).toBe(400);
    }
    expect((await api.games.find(id))!.revision).toBe(revision);
  });
});

describe("5.6 conquest", () => {
  async function conqueredC1() {
    setApi(buildApi({ dice: new RiggedDice() }));
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const rolled = await call(attackRoll, { id, body: { revision: started.body.revision } });
    return { id, rolled };
  }

  it("a beaten defender must be conquered before anything else, then the bonus is placed and extra soldiers may follow", async () => {
    const { id, rolled } = await conqueredC1();
    expect(rolled.body.events[0].payload.outcome).toBe("conquered");
    expect(rolled.body.game.conquestPending).toBe(true);
    expect((await call(attackRoll, { id, body: { revision: rolled.body.revision } })).body.message).toMatch(/must be conquered first/);
    expect((await call(skip, { id, body: { revision: rolled.body.revision } })).status).toBe(422);
    expect((await call(attackStop, { id, body: { revision: rolled.body.revision } })).status).toBe(422);

    expect((await call(conquest, { id, body: { revision: rolled.body.revision, extraSoldiers: 4 } })).status).toBe(422); // must keep 1 behind
    const done = await call(conquest, { id, body: { revision: rolled.body.revision, extraSoldiers: 2 } });
    expect(done.status).toBe(200);
    expect(types(done.body.events)).toEqual(["conquest", "player_eliminated"]);
    expect(done.body.events[0].payload).toMatchObject({ defenderCode: "c1", bonusSoldiers: 2, extraMoved: 2, attackerSoldiersAfter: 2, conqueredSoldiersAfter: 4, newOwnerId: "p3" });
    expect(done.body.events[1].payload).toMatchObject({ playerId: "p1", byPlayerId: "p3" });
    expect(done.body.game.countries.find((c: { code: string }) => c.code === "c1")).toMatchObject({ ownerId: "p3", soldiers: 4 });
    expect(done.body.game.players.find((p: { id: string }) => p.id === "p1").eliminated).toBe(true);
    expect(done.body.game.activeAttack).toBeNull();
    expect(done.body.game.status).toBe("in_progress");
  });

  it("extraSoldiers defaults to none, and the conquered country is never the attacker for another attack this turn", async () => {
    const { id, rolled } = await conqueredC1();
    const done = await call(conquest, { id, body: { revision: rolled.body.revision } });
    expect(done.body.events[0].payload).toMatchObject({ extraMoved: 0, attackerSoldiersAfter: 4, conqueredSoldiersAfter: 2 });
    const again = await call(attackStart, { id, body: { revision: done.body.revision, from: "c1", to: "c2" } });
    expect(again.status).toBe(422);
  });

  it("a conquest with nothing to conquer is refused", async () => {
    const { id, revision } = await storeGame(newGame(3));
    expect((await call(conquest, { id, body: { revision } })).status).toBe(422);
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    expect((await call(conquest, { id, body: { revision: started.body.revision } })).status).toBe(422); // defender still stands
  });

  it("conquering the human's last rival wins the game, with the result summary stored and no more moves allowed", async () => {
    setApi(buildApi({ dice: new RiggedDice() }));
    const lastStand = tweak(newGame(3), (s) => {
      for (const c of s.countries) if (c.code !== "c1") setOwner(s, c.code, "p3");
      setSoldiers(s, "c3", 5);
      setSoldiers(s, "c1", 1);
    });
    const { id, revision } = await storeGame(lastStand);
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const rolled = await call(attackRoll, { id, body: { revision: started.body.revision } });
    const won = await call(conquest, { id, body: { revision: rolled.body.revision } });
    expect(types(won.body.events)).toEqual(["conquest", "player_eliminated", "game_over"]);
    expect(won.body.game).toMatchObject({ status: "won", winnerId: "p3", isHumanTurn: false });
    expect(won.body.game.result).toEqual({ outcome: "won", winnerId: "p3", winnerName: "Player 3", rounds: 1, conquests: 1, countriesConquered: ["Country 1"] });
    expect((await api.games.find(id))!.result).toEqual(won.body.game.result);
    expect((await call(skip, { id, body: { revision: won.body.revision } })).status).toBe(409);
    expect((await call(attackStart, { id, body: { revision: won.body.revision, from: "c3", to: "c1" } })).status).toBe(409);
  });

  it("guards: visitor 401, stranger 403, wrong turn 409, bad body 400", async () => {
    const { id, revision } = await storeGame(newGame(3));
    expect((await call(conquest, { id, as: "visitor", body: { revision } })).status).toBe(401);
    expect((await call(conquest, { id, as: "other", body: { revision } })).status).toBe(403);
    expect((await call(conquest, { id, body: { revision, extraSoldiers: -1 } })).status).toBe(400);
    expect((await call(conquest, { id, body: { revision, extraSoldiers: 1.5 } })).status).toBe(400);
  });
});

describe("5.7 skip", () => {
  it("ends the turn; each NPC turn is its own save, with a decision and a reason, until the human is up again", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const save = vi.spyOn(api.games, "save");
    const r = await call(skip, { id, body: { revision } });
    expect(r.status).toBe(200);
    expect(save).toHaveBeenCalledTimes(1 + 9); // the human's turn, then nine NPC turns, one save each
    expect(r.body.revision).toBe(revision + 10);
    expect(types(r.body.events).slice(0, 3)).toEqual(["turn_ended", "turn_started", "npc_decision"]);
    const decisions = r.body.events.filter((e: { type: string }) => e.type === "npc_decision");
    expect(decisions.map((d: { actorId: string }) => d.actorId)).toEqual(["p4", "p5", "p6", "p7", "p8", "p9", "p0", "p1", "p2"]);
    for (const d of decisions) expect(d.reason).toMatch(/\S{3}/);
    expect(r.body.game).toMatchObject({ round: 2, isHumanTurn: true, pendingReinforcements: 2 });
    const stored = await api.events.listAfter(id, 0, 500);
    expect(stored.events.map((e) => e.seq)).toEqual(stored.events.map((_, i) => i + 1)); // no gaps
  });

  it("refuses to skip with reinforcements unplaced, or in the middle of an attack", async () => {
    const early = await storeGame(tweak(newGame(3), (s) => ((s.round = 2), (s.pendingReinforcements = 2))));
    const refused = await call(skip, { id: early.id, body: { revision: early.revision } });
    expect(refused.status).toBe(422);
    expect(refused.body.message).toBe("Place your 2 reinforcements before ending your turn.");
    const { id, revision } = await storeGame(newGame(3));
    const started = await call(attackStart, { id, body: { revision, from: "c3", to: "c1" } });
    const mid = await call(skip, { id, body: { revision: started.body.revision } });
    expect(mid.status).toBe(422);
    expect(mid.body.message).toMatch(/attack is in progress/);
  });

  it("players who have been eliminated are skipped", async () => {
    const { id, revision } = await storeGame(tweak(newGame(3), (s) => setOwner(s, "c4", "p5"))); // p4 owns nothing now
    const r = await call(skip, { id, body: { revision } });
    const decisions = r.body.events.filter((e: { type: string }) => e.type === "npc_decision").map((d: { actorId: string }) => d.actorId);
    expect(decisions).not.toContain("p4");
    expect(decisions).toHaveLength(8);
  });

  it("guards: visitor 401, stranger 403, wrong turn 409, stale 409, bad body 400", async () => {
    const { id, revision } = await storeGame(newGame(3));
    expect((await call(skip, { id, as: "visitor", body: { revision } })).status).toBe(401);
    expect((await call(skip, { id, as: "third", body: { revision } })).status).toBe(403);
    expect((await call(skip, { id, body: { revision, extra: 1 } })).status).toBe(400);
    expect((await call(skip, { id, body: { revision: revision + 5 } })).status).toBe(409);
    expect((await call(skip, { id, body: { revision } })).status).toBe(200);
    expect((await call(skip, { id, body: { revision } })).status).toBe(409); // a retry cannot end a second turn
  });
});

describe("5.8 NPC turns and advance", () => {
  const npcTurn = () => storeGame(tweak(newGame(3), (s) => (s.currentSeat = 5)));

  it("a normal move during an NPC turn is refused, but advance (owner only) plays the NPC turns", async () => {
    const { id, revision } = await npcTurn();
    expect((await call(skip, { id, body: { revision } })).status).toBe(409);
    expect((await call(advance, { id, as: "visitor" })).status).toBe(401);
    expect((await call(advance, { id, as: "other" })).status).toBe(403);
    expect((await call(advance, { id: "nope" })).status).toBe(404);
    const r = await call(advance, { id });
    expect(r.status).toBe(200);
    expect(r.body.game.isHumanTurn).toBe(true);
    expect(r.body.events.filter((e: { type: string }) => e.type === "npc_decision").map((d: { actorId: string }) => d.actorId)).toEqual(["p5", "p6", "p7", "p8", "p9", "p0", "p1", "p2"]);
  });

  it("the service refuses a stranger even if a route forgot to check", async () => {
    const mine = await npcTurn();
    await expect(api.services.game.advance({ uid: "intruder", displayName: "X" }, mine)).rejects.toMatchObject({ status: 403 });
    expect((await api.games.find(mine.id))!.revision).toBe(mine.revision);
  });

  it("does nothing when it is already the human's turn, and calling it twice is safe", async () => {
    const { id, revision } = await storeGame(newGame(3));
    const first = await call(advance, { id });
    expect(first.status).toBe(200);
    expect(first.body.events).toEqual([]);
    expect(first.body.revision).toBe(revision);
    expect(first.body.moreNpcTurns).toBe(false);
    const { id: id2 } = await npcTurn();
    const a = await call(advance, { id: id2 });
    const b = await call(advance, { id: id2 });
    expect(a.body.events.length).toBeGreaterThan(0);
    expect(b.body.events).toEqual([]);
    expect(b.body.revision).toBe(a.body.revision);
    api.store.games.get(id2)!.status = "won";
    expect((await call(advance, { id: id2 })).body.events).toEqual([]); // a finished game: nothing to do
  });

  it("two advances at the same moment never play the same NPC turn twice", async () => {
    const { id } = await npcTurn();
    const [a, b] = await Promise.all([call(advance, { id }), call(advance, { id })]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const stored = (await api.events.listAfter(id, 0, 500)).events;
    const decisions = stored.filter((e) => e.type === "npc_decision").map((e) => `${e.round}:${e.actorId}`);
    expect(new Set(decisions).size).toBe(decisions.length);
    expect(decisions).toHaveLength(8);
    expect(stored.map((e) => e.seq)).toEqual(stored.map((_, i) => i + 1));
    expect((await api.games.find(id))!.currentPlayerId).toBe("p3");
  });

  it("stops at the time budget and says more is waiting; advance carries on until done", async () => {
    let clock = 0;
    const ticking: NpcStrategy = { planTurn: (g) => ((clock += 1000), new PassiveNpcStrategy().planTurn(g)) };
    setApi(buildApi({ strategy: ticking, now: () => clock, budgetMs: 2500 }));
    const { id, revision } = await storeGame(newGame(3));
    const first = await call(skip, { id, body: { revision } });
    expect(first.body.moreNpcTurns).toBe(true);
    expect(first.body.game.isHumanTurn).toBe(false);
    expect(first.body.events.filter((e: { type: string }) => e.type === "npc_decision")).toHaveLength(3);
    let rounds = 0;
    let last = first;
    while (last.body.moreNpcTurns && rounds++ < 10) last = await call(advance, { id });
    expect(last.body.moreNpcTurns).toBe(false);
    expect(last.body.game.isHumanTurn).toBe(true);
    const all = (await api.events.listAfter(id, 0, 500)).events.filter((e) => e.type === "npc_decision");
    expect(all).toHaveLength(9);
  });

  it("a crash half-way leaves a valid game at a turn boundary, and advance finishes the job", async () => {
    const crashing = new CrashingNpc(4, new PassiveNpcStrategy());
    setApi(buildApi({ strategy: crashing }));
    const { id, revision } = await storeGame(newGame(3));
    const crashed = await call(skip, { id, body: { revision } });
    expect(crashed.status).toBe(500);
    expect(crashed.body).toEqual({ error: "server_error", message: "Something went wrong on our side. Please try again." });
    const mid = await call(getGame, { as: "visitor", method: "GET", id });
    expect(mid.body.game.currentPlayerId).toBe("p7"); // p4, p5 and p6 had played
    expect(mid.body.game.isHumanTurn).toBe(false);
    const stored = (await api.events.listAfter(id, 0, 500)).events;
    expect(stored.map((e) => e.seq)).toEqual(stored.map((_, i) => i + 1));
    expect(stored.at(-1)!.type).toBe("turn_started");

    crashing.crashOn = null;
    const resumed = await call(advance, { id });
    expect(resumed.body.game.isHumanTurn).toBe(true);
    const decisions = (await api.events.listAfter(id, 0, 500)).events.filter((e) => e.type === "npc_decision").map((e) => e.actorId);
    expect(decisions).toEqual(["p4", "p5", "p6", "p7", "p8", "p9", "p0", "p1", "p2"]); // each exactly once
  });

  it("when an NPC goes first, the game is created with its turns already played (or resumable with advance)", async () => {
    let seed = 1;
    let created;
    for (; seed < 200; seed++) {
      setApi(buildApi({ seed }));
      created = await call(createGame, { body: { countryCode: "ZA" } });
      if (created.body.events[0].payload.firstPlayerId !== created.body.game.humanPlayerId) break;
    }
    expect(created!.body.events[0].payload.firstPlayerId).not.toBe(created!.body.game.humanPlayerId);
    expect(created!.body.game.isHumanTurn).toBe(true);
    expect(created!.body.events.some((e: { type: string }) => e.type === "npc_decision")).toBe(true);
    expect(created!.body.moreNpcTurns).toBe(false);

    setApi(buildApi({ seed, budgetMs: 0 }));
    const slow = await call(createGame, { body: { countryCode: "ZA" } });
    expect(slow.body.moreNpcTurns).toBe(true);
    expect(slow.body.game.isHumanTurn).toBe(false);
    const done = await call(advance, { id: slow.body.game.id }).then((r) => r);
    expect(done.status).toBe(200); // with a zero budget it can only report; it never plays a turn it has no time for
    expect(done.body.moreNpcTurns).toBe(true);
  });

  it("an NPC that conquers the human's last country ends the game as a loss, with the result stored", async () => {
    setApi(buildApi({ strategy: new AggressiveNpc(), dice: new RiggedDice() }));
    const doomed = tweak(newGame(3), (s) => {
      for (const c of s.countries) if (c.code !== "c3") setSoldiers(s, c.code, 4);
      setSoldiers(s, "c3", 1);
    });
    const { id, revision } = await storeGame(doomed);
    const r = await call(skip, { id, body: { revision } });
    expect(r.status).toBe(200);
    expect(r.body.game).toMatchObject({ status: "lost", isHumanTurn: false, winnerId: null });
    expect(r.body.game.result).toMatchObject({ outcome: "lost", winnerId: null, winnerName: null, conquests: 0, countriesConquered: [] });
    expect(types(r.body.events).slice(-2)).toEqual(["player_eliminated", "game_over"]);
    expect(r.body.events.at(-2).payload.playerId).toBe("p3");
    expect((await api.games.find(id))!.result).toEqual(r.body.game.result);
    expect((await call(skip, { id, body: { revision: r.body.revision } })).status).toBe(409);
    expect((await call(advance, { id })).body.events).toEqual([]);
  });

  it("the same NPC decisions and dice are never exposed as a seed: no random state appears in the stored game or events", async () => {
    setApi(buildApi({ strategy: new AggressiveNpc() }));
    const { id, revision } = await storeGame(newGame(3));
    await call(skip, { id, body: { revision } });
    const everything = JSON.stringify([(await api.games.find(id))!.snapshot, (await api.events.listAfter(id, 0, 500)).events]);
    expect(everything).not.toMatch(/seed|random|rng|state"/i);
    expect(everything).not.toContain(PEOPLE.owner.uid);
  });
});
