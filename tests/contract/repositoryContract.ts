import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BattleEngine } from "@/domain/BattleEngine";
import { DiceRoller } from "@/domain/DiceRoller";
import { Game } from "@/domain/Game";
import { GameRuleError, InvalidGameDataError } from "@/domain/errors";
import { SeededRandomSource } from "@/domain/random";
import { RulesService } from "@/domain/RulesService";
import {
  EventNotFoundError,
  EventSequenceError,
  GameConflictError,
  GameNotFoundError,
  InvalidEventError,
  MAX_COMMENTARY_LENGTH,
  MAX_EVENTS_PER_SAVE,
  MAX_EVENT_PAGE_SIZE,
  MAX_GAMES_LISTED,
  TooManyEventsError,
  eventId,
  liveFacts,
} from "@/domain/ports";
import type { EventType, GameRecord, GameResult, NewEvent } from "@/domain/ports";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { StandInPlayer } from "../helpers/StandInPlayer";
import { conquer, newGame, setOwner, setSoldiers, setups, tweak } from "../helpers/games";
import type { RepositoryHarness } from "./harness";

// The repository contract: ONE set of tests that every version of the repositories must pass.
// Run on the in-memory fakes by `npm test`, and on real Firestore (the emulator) by `npm run test:emulator`.
// Test names are identical in both runs so the two sets of results can be compared line by line.

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));

const created = (): NewEvent => ({ type: "game_created", round: 1, actorId: null, payload: { firstPlayerId: "p0" } });

function ev(type: EventType = "turn_ended", n = 0, extra: Partial<NewEvent> = {}): NewEvent {
  return { type, round: 1, actorId: "p0", payload: { n }, ...extra };
}

const many = (count: number, from = 0): NewEvent[] => Array.from({ length: count }, (_, i) => ev("battle_round", from + i));

function lostGame() {
  const lost = tweak(newGame(), (s) => {
    setSoldiers(s, "c0", 5);
    setSoldiers(s, "c3", 1);
  });
  conquer(lost, "c0", "c3"); // the human is eliminated: the game is lost
  return lost;
}

function lostResult(game: ReturnType<typeof lostGame>): GameResult {
  return { outcome: "lost", winnerId: null, winnerName: null, rounds: game.round, conquests: 0, countriesConquered: [] };
}

export function describeRepositoryContract(makeHarness: () => Promise<RepositoryHarness>): void {
  describe("repository contract", () => {
    let h: RepositoryHarness;

    beforeEach(async () => {
      h = await makeHarness();
    });

    afterEach(async () => {
      await h.dispose();
    });

    /** A stored game: the human (p3) owns Country 3, p0 moves first. */
    async function storeNewGame(options: { first?: number; owner?: string } = {}) {
      const game = newGame(options.first ?? 0);
      const saved = await h.games.create({
        ownerUid: options.owner ?? "u1",
        ownerName: "Ada",
        game,
        initialEvents: [created()],
      });
      return { game, record: saved.record };
    }

    // ================================================================ games: creating

    describe("games: creating", () => {
      it("stores the snapshot and the copies, and find returns exactly what create returned", async () => {
        h.clock.set("2026-11-01T10:00:00.000Z");
        const game = newGame(2);
        const { record, events } = await h.games.create({ ownerUid: "u1", ownerName: "Ada", game, initialEvents: [created()] });

        expect(record.snapshot).toEqual(game.snapshot());
        expect(record).toMatchObject({
          ownerUid: "u1",
          ownerName: "Ada",
          humanPlayerId: "p3",
          humanCountryCode: "c3",
          humanCountryName: "Country 3",
          status: "in_progress",
          round: 1,
          currentPlayerId: "p2",
          winnerId: null,
          lastSeq: 1,
          revision: 1,
        });
        expect(record.countryNames).toEqual(Array.from({ length: 10 }, (_, i) => `country ${i}`));
        expect(record.createdAt).toEqual(new Date("2026-11-01T10:00:00.000Z"));
        expect(record.updatedAt).toEqual(record.createdAt);
        expect(events).toHaveLength(1);
        expect(await h.games.find(record.id)).toEqual(record);
      });

      it("gives each game a different random 20-character id", async () => {
        const ids = [];
        for (let i = 0; i < 3; i++) ids.push((await storeNewGame()).record.id);
        for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{20}$/);
        expect(new Set(ids).size).toBe(3);
      });

      it("writes the first events under zero-padded numbers", async () => {
        const { record, events } = await h.games.create({
          ownerUid: "u1",
          ownerName: "Ada",
          game: newGame(),
          initialEvents: [created(), ev("turn_started", 1), ev("turn_ended", 2)],
        });
        expect(events.map((e) => e.seq)).toEqual([1, 2, 3]);
        expect(record.lastSeq).toBe(3);
        expect(await h.rawEventIds(record.id)).toEqual(["000001", "000002", "000003"]);
        const page = await h.events.listAfter(record.id, 0);
        expect(page.events.map((e) => e.type)).toEqual(["game_created", "turn_started", "turn_ended"]);
      });

      it("refuses a bad first event list, and too many events, writing nothing", async () => {
        const attempt = (initialEvents: NewEvent[]) => h.games.create({ ownerUid: "u1", ownerName: "Ada", game: newGame(), initialEvents });
        await expect(attempt([ev()])).rejects.toBeInstanceOf(InvalidEventError);
        await expect(attempt([])).rejects.toBeInstanceOf(InvalidEventError);
        const tooMany = await attempt([created(), ...many(MAX_EVENTS_PER_SAVE)]).catch((e) => e);
        expect(tooMany).toBeInstanceOf(TooManyEventsError);
        expect(tooMany).toMatchObject({ count: MAX_EVENTS_PER_SAVE + 1, max: MAX_EVENTS_PER_SAVE });
        expect(await h.games.listForOwner("u1")).toEqual([]);
      });

      it("accepts exactly the most events one save may hold", async () => {
        const { record } = await h.games.create({
          ownerUid: "u1",
          ownerName: "Ada",
          game: newGame(),
          initialEvents: [created(), ...many(MAX_EVENTS_PER_SAVE - 1)],
        });
        expect(record.lastSeq).toBe(MAX_EVENTS_PER_SAVE);
        expect((await h.rawEventIds(record.id)).length).toBe(MAX_EVENTS_PER_SAVE);
      });

      it("accepts exactly the most events in a later save too", async () => {
        const { game, record } = await storeNewGame();
        const out = await h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: many(MAX_EVENTS_PER_SAVE) });
        expect(out.events).toHaveLength(MAX_EVENTS_PER_SAVE);
        expect(out.record.lastSeq).toBe(1 + MAX_EVENTS_PER_SAVE);
        expect((await h.rawEventIds(record.id)).length).toBe(1 + MAX_EVENTS_PER_SAVE);
        expect((await h.games.load(record.id)).record.revision).toBe(2);
      });

      it("refuses a game that does not start with the human owning one country, and blank owner details", async () => {
        const twoCountries = tweak(newGame(), (s) => setOwner(s, "c4", "p3"));
        await expect(h.games.create({ ownerUid: "u1", ownerName: "Ada", game: twoCountries, initialEvents: [created()] })).rejects.toThrow(
          /exactly one country/,
        );
        await expect(h.games.create({ ownerUid: "", ownerName: "Ada", game: newGame(), initialEvents: [created()] })).rejects.toBeInstanceOf(
          InvalidGameDataError,
        );
        await expect(h.games.create({ ownerUid: "u1", ownerName: " ", game: newGame(), initialEvents: [created()] })).rejects.toBeInstanceOf(
          InvalidGameDataError,
        );
        expect(await h.games.listForOwner("u1")).toEqual([]);
      });
    });

    // ================================================================ games: loading

    describe("games: loading", () => {
      it("gives back an identical Game", async () => {
        const { game, record } = await storeNewGame({ first: 4 });
        const loaded = await h.games.load(record.id);
        expect(loaded.game.snapshot()).toEqual(game.snapshot());
        expect(loaded.record).toEqual(record);
        expect(loaded.game).not.toBe(game);
      });

      it("gives back an identical Game from the middle of an attack and from a pending conquest", async () => {
        for (const file of ["snapshot-v1-mid-attack.json", "snapshot-v1-conquest-pending.json"]) {
          const original = Game.fromSnapshot(fixture(file));
          const { record } = (await h.games.create({ ownerUid: "u1", ownerName: "Ada", game: original, initialEvents: [created()] }));
          const { game } = await h.games.load(record.id);
          expect(game.snapshot()).toEqual(original.snapshot());
          expect(game.activeAttack).toEqual(original.activeAttack);
          expect(game.pendingConquest).toEqual(original.pendingConquest);
        }
      });

      it("gives null from find and GameNotFoundError from load for an unknown id", async () => {
        expect(await h.games.find("doesNotExist")).toBeNull();
        await expect(h.games.load("doesNotExist")).rejects.toBeInstanceOf(GameNotFoundError);
      });

      it("reports a damaged stored snapshot clearly, naming the game", async () => {
        const { record } = await storeNewGame();
        await h.corruptSnapshot(record.id);
        const error = await h.games.load(record.id).catch((e) => e);
        expect(error).toBeInstanceOf(InvalidGameDataError);
        expect(error.message).toContain(record.id);
      });
    });

    // ================================================================ games: saving

    describe("games: saving", () => {
      it("saves the move: new snapshot, copies, revision, event numbers and time", async () => {
        const { game, record } = await storeNewGame();
        h.clock.advance(5000);
        game.endTurn();
        const out = await h.games.save({ gameId: record.id, expectedRevision: record.revision, game, newEvents: [ev("turn_ended", 1), ev("turn_started", 2)] });

        expect(out.record.revision).toBe(2);
        expect(out.record.lastSeq).toBe(3);
        expect(out.events.map((e) => e.seq)).toEqual([2, 3]);
        expect(out.record.snapshot).toEqual(game.snapshot());
        expect(out.record).toMatchObject({ round: 1, currentPlayerId: "p1", status: "in_progress" });
        expect(out.record.createdAt).toEqual(record.createdAt);
        expect(out.record.updatedAt).toEqual(new Date(record.createdAt.getTime() + 5000));
        expect(await h.games.find(record.id)).toEqual(out.record);
        expect((await h.games.load(record.id)).game.snapshot()).toEqual(game.snapshot());
      });

      it("keeps the copies in step with the snapshot, and leaves the facts fixed at creation alone", async () => {
        const { record } = await storeNewGame();
        const lost = tweak(newGame(), (s) => {
          setSoldiers(s, "c0", 5);
          setSoldiers(s, "c3", 1);
        });
        conquer(lost, "c0", "c3"); // the human is eliminated: the game is lost
        const out = await h.games.save({ gameId: record.id, expectedRevision: 1, game: lost, newEvents: [ev("game_over")], result: lostResult(lost) });

        expect(out.record).toMatchObject(liveFacts(lost));
        expect(out.record.status).toBe("lost");
        expect(out.record).toMatchObject({
          humanPlayerId: "p3",
          humanCountryCode: "c3",
          humanCountryName: "Country 3",
          ownerUid: "u1",
          countryNames: record.countryNames,
        });
      });

      it("a finished game is saved with its result summary, which comes back unchanged, and nothing can change it afterwards", async () => {
        const { record } = await storeNewGame();
        expect(record.result).toBeNull();
        const lost = lostGame();
        const summary = lostResult(lost);
        const out = await h.games.save({ gameId: record.id, expectedRevision: 1, game: lost, newEvents: [ev("game_over")], result: summary });
        expect(out.record.result).toEqual(summary);
        expect((await h.games.find(record.id))!.result).toEqual(summary);
        expect((await h.games.listForOwner("u1"))[0].result).toEqual(summary);
        const again = await h.games.save({ gameId: record.id, expectedRevision: 2, game: lost, newEvents: [], result: summary }).catch((e) => e);
        expect(again).toBeInstanceOf(GameRuleError);
        expect((await h.games.find(record.id))!.revision).toBe(2);
      });

      it("refuses a finished game with no result, a result that disagrees with the game, or a result on a game still in progress", async () => {
        const { game, record } = await storeNewGame();
        const lost = lostGame();
        const good = lostResult(lost);
        const attempts: { game: typeof lost; result?: typeof good }[] = [
          { game: lost },
          { game: lost, result: { ...good, outcome: "won" } },
          { game: lost, result: { ...good, rounds: good.rounds + 1 } },
          { game: lost, result: { ...good, winnerId: "p0", winnerName: "x" } },
          { game: lost, result: { ...good, conquests: 0, countriesConquered: ["Country 0"] } },
          { game: lost, result: { ...good, conquests: 2, countriesConquered: ["Country 0", "Country 0"] } },
          { game, result: good },
        ];
        for (const attempt of attempts) {
          const error = await h.games.save({ gameId: record.id, expectedRevision: 1, newEvents: [], ...attempt }).catch((e) => e);
          expect(error).toBeInstanceOf(GameRuleError);
        }
        const stored = (await h.games.find(record.id))!;
        expect(stored.revision).toBe(1);
        expect(stored.result).toBeNull();
        expect(stored.status).toBe("in_progress");
      });

      it("counts a save with no new events", async () => {
        const { game, record } = await storeNewGame();
        const out = await h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [] });
        expect(out.record.revision).toBe(2);
        expect(out.record.lastSeq).toBe(1);
        expect(out.events).toEqual([]);
      });

      it("refuses a save made from an old revision, and changes nothing", async () => {
        const { game, record } = await storeNewGame();
        const first = await h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("turn_ended", 1)] });
        const idsBefore = await h.rawEventIds(record.id);

        game.endTurn();
        const error = await h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("turn_ended", 2), ev("turn_started", 3)] }).catch((e) => e);
        expect(error).toBeInstanceOf(GameConflictError);
        expect(error).toMatchObject({ gameId: record.id, expectedRevision: 1, actualRevision: 2 });
        expect(error.message).toMatch(/Please retry/);

        expect(await h.games.find(record.id)).toEqual(first.record);
        expect(await h.rawEventIds(record.id)).toEqual(idsBefore);
      });

      it("lets exactly one of two simultaneous saves of the same revision win", async () => {
        const { record } = await storeNewGame();
        const a = newGame();
        const b = newGame();
        a.endTurn();
        b.endTurn();
        b.endTurn();
        const results = await Promise.allSettled([
          h.games.save({ gameId: record.id, expectedRevision: 1, game: a, newEvents: [ev("turn_ended", 1)] }),
          h.games.save({ gameId: record.id, expectedRevision: 1, game: b, newEvents: [ev("turn_ended", 2), ev("turn_ended", 3)] }),
        ]);
        const winners = results.filter((r) => r.status === "fulfilled");
        const losers = results.filter((r) => r.status === "rejected");
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect((losers[0] as PromiseRejectedResult).reason).toBeInstanceOf(GameConflictError);

        const stored = (await h.games.find(record.id))!;
        expect(stored.revision).toBe(2);
        const won = (winners[0] as PromiseFulfilledResult<{ events: unknown[] }>).value;
        expect(stored.lastSeq).toBe(1 + won.events.length);
        expect((await h.rawEventIds(record.id)).length).toBe(stored.lastSeq);
      });

      it("refuses to save a game that does not exist", async () => {
        await expect(h.games.save({ gameId: "doesNotExist", expectedRevision: 1, game: newGame(), newEvents: [] })).rejects.toBeInstanceOf(
          GameNotFoundError,
        );
      });

      it("leaves no half-written events when a save fails part-way", async () => {
        const { game, record } = await storeNewGame();
        await h.plantStrayEvent(record.id, 3); // new events would be 2, 3, 4: number 3 is taken
        const idsBefore = await h.rawEventIds(record.id);
        expect(idsBefore).toEqual(["000001", "000003"]);

        game.endTurn();
        await expect(
          h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("turn_ended", 1), ev("turn_started", 2), ev("turn_ended", 3)] }),
        ).rejects.toBeInstanceOf(EventSequenceError);

        expect(await h.rawEventIds(record.id)).toEqual(idsBefore); // event 2 was not written
        expect(await h.games.find(record.id)).toEqual(record); // revision, snapshot and lastSeq unchanged
        expect((await h.games.load(record.id)).game.currentPlayerId).toBe("p0");
      });

      it("refuses events that cannot be stored before writing anything", async () => {
        const { game, record } = await storeNewGame();
        const bad: [string, NewEvent[]][] = [
          ["a list inside a list", [ev("battle_round", 0), ev("battle_round", 1, { payload: { dice: [[1, 2], [3, 4]] } })]],
          ["an undefined value", [ev("transfer", 0, { payload: { amount: undefined } })]],
          ["a number that is not finite", [ev("transfer", 0, { payload: { amount: Number.NaN } })]],
          ["a Date inside the payload", [ev("transfer", 0, { payload: { when: new Date() } })]],
          ["a payload that is too big", [ev("transfer", 0, { payload: { text: "x".repeat(25_000) } })]],
          ["an unknown type", [{ ...ev(), type: "party" as EventType }]],
          ["a round of 0", [{ ...ev(), round: 0 }]],
          ["a blank reason", [ev("npc_decision", 0, { reason: "   " })]],
        ];
        for (const [label, newEvents] of bad) {
          await expect(h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents }), label).rejects.toBeInstanceOf(InvalidEventError);
        }
        await expect(
          h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: many(MAX_EVENTS_PER_SAVE + 1) }),
        ).rejects.toBeInstanceOf(TooManyEventsError);
        expect(await h.games.find(record.id)).toEqual(record);
        expect(await h.rawEventIds(record.id)).toEqual(["000001"]);
      });
    });

    // ================================================================ games: listing

    describe("games: listing", () => {
      it("lists a user's games newest first, with filters and a limit", async () => {
        h.clock.set("2026-11-01T10:00:00.000Z");
        const a = (await storeNewGame({ owner: "u1" })).record;
        h.clock.advance(60_000);
        const b = (await storeNewGame({ owner: "u1" })).record;
        h.clock.advance(60_000);
        const c = (await storeNewGame({ owner: "u2" })).record;
        h.clock.advance(60_000);
        const d = (await storeNewGame({ owner: "u1" })).record;

        h.clock.advance(60_000);
        const lost = tweak(newGame(), (s) => {
          setSoldiers(s, "c0", 5);
          setSoldiers(s, "c3", 1);
        });
        conquer(lost, "c0", "c3");
        await h.games.save({ gameId: b.id, expectedRevision: 1, game: lost, newEvents: [ev("game_over")], result: lostResult(lost) });

        const ids = async (owner: string, options?: Parameters<typeof h.games.listForOwner>[1]) =>
          (await h.games.listForOwner(owner, options)).map((g) => g.id);

        expect(await ids("u1")).toEqual([d.id, b.id, a.id]); // newest first, by when they were created
        expect(await ids("u2")).toEqual([c.id]);
        expect(await ids("nobody")).toEqual([]);
        expect(await ids("u1", { status: "lost" })).toEqual([b.id]);
        expect(await ids("u1", { status: "in_progress" })).toEqual([d.id, a.id]);
        expect(await ids("u1", { status: "won" })).toEqual([]);
        expect(await ids("u1", { limit: 2 })).toEqual([d.id, b.id]);
        expect(await ids("u1", { status: "in_progress", limit: 1 })).toEqual([d.id]);
      });

      it("returns list rows without the snapshot, carrying the copies", async () => {
        const { record } = await storeNewGame();
        const [row] = await h.games.listForOwner("u1");
        expect("snapshot" in row).toBe(false);
        const { snapshot: _snapshot, ...expected } = record;
        void _snapshot;
        expect(row).toEqual(expected);
      });

      it("refuses a bad limit or a blank owner", async () => {
        for (const limit of [0, -1, 1.5, MAX_GAMES_LISTED + 1]) {
          await expect(h.games.listForOwner("u1", { limit }), `limit ${limit}`).rejects.toBeInstanceOf(RangeError);
        }
        await expect(h.games.listForOwner("")).rejects.toBeInstanceOf(RangeError);
      });
    });

    // ================================================================ events

    describe("events", () => {
      /** A game with 520 events: 100 from creation, then saves of 200, 200 and 20. */
      async function gameWith520Events() {
        const game = newGame();
        const first = await h.games.create({ ownerUid: "u1", ownerName: "Ada", game, initialEvents: [created(), ...many(99, 1)] });
        let record: GameRecord = first.record;
        let next = 100;
        for (const count of [200, 200, 20]) {
          record = (await h.games.save({ gameId: record.id, expectedRevision: record.revision, game, newEvents: many(count, next) })).record;
          next += count;
        }
        expect(record.lastSeq).toBe(520);
        return record;
      }

      it("come back in order, with no gaps or repeats, across pages", async () => {
        const record = await gameWith520Events();
        const seen: number[] = [];
        const flags: boolean[] = [];
        let after = 0;
        for (let guard = 0; guard < 20; guard++) {
          const page = await h.events.listAfter(record.id, after, 100);
          expect(page.events.length).toBeLessThanOrEqual(100);
          seen.push(...page.events.map((e) => e.seq));
          flags.push(page.hasMore);
          after = page.nextAfterSeq;
          if (!page.hasMore) break;
        }
        expect(seen).toEqual(Array.from({ length: 520 }, (_, i) => i + 1));
        expect(flags).toEqual([true, true, true, true, true, false]);
        expect(after).toBe(520);

        const ids = await h.rawEventIds(record.id);
        expect(ids).toEqual(Array.from({ length: 520 }, (_, i) => eventId(i + 1)));
      });

      it("keep their contents in order: event 250 is the 250th event written", async () => {
        const record = await gameWith520Events();
        const page = await h.events.listAfter(record.id, 249, 3);
        expect(page.events.map((e) => [e.seq, e.payload.n])).toEqual([
          [250, 249],
          [251, 250],
          [252, 251],
        ]);
      });

      it("can be read from any number onwards, and an unknown game or the end gives an empty page", async () => {
        const record = await gameWith520Events();
        const middle = await h.events.listAfter(record.id, 250, 50);
        expect(middle.events.map((e) => e.seq)).toEqual(Array.from({ length: 50 }, (_, i) => 251 + i));
        expect(middle).toMatchObject({ hasMore: true, nextAfterSeq: 300 });

        expect(await h.events.listAfter(record.id, 520)).toEqual({ events: [], hasMore: false, nextAfterSeq: 520 });
        expect(await h.events.listAfter(record.id, 9999)).toEqual({ events: [], hasMore: false, nextAfterSeq: 9999 });
        expect(await h.events.listAfter("doesNotExist", 0)).toEqual({ events: [], hasMore: false, nextAfterSeq: 0 });
      });

      it("limit pages to the largest allowed size and to the default size", async () => {
        const record = await gameWith520Events();
        const huge = await h.events.listAfter(record.id, 0, 100_000);
        expect(huge.events).toHaveLength(MAX_EVENT_PAGE_SIZE);
        expect(huge.hasMore).toBe(true);
        const dflt = await h.events.listAfter(record.id, 0);
        expect(dflt.events).toHaveLength(200);
        expect(dflt.hasMore).toBe(true);
      });

      it("refuse a bad starting number or page size", async () => {
        const { record } = await storeNewGame();
        for (const afterSeq of [-1, 1.5, Number.NaN]) {
          await expect(h.events.listAfter(record.id, afterSeq), `afterSeq ${afterSeq}`).rejects.toBeInstanceOf(RangeError);
        }
        for (const limit of [0, -5, 2.5]) {
          await expect(h.events.listAfter(record.id, 0, limit), `limit ${limit}`).rejects.toBeInstanceOf(RangeError);
        }
      });

      it("keep every field they were given, and leave out the ones they were not", async () => {
        const { record } = await storeNewGame();
        h.clock.advance(1000);
        const payload = { attacker: "c0", dice: [1, 4], pairings: [{ a: 1, d: 2, winner: "defender" }, { a: 4, d: 3, winner: "attacker" }], nothing: null, nested: { ok: true, n: 2.5 } };
        const game = newGame();
        const out = await h.games.save({
          gameId: record.id,
          expectedRevision: 1,
          game,
          newEvents: [
            { type: "npc_decision", round: 2, actorId: "p4", payload, reason: "Attacking Chad: 78% win chance" },
            { type: "turn_ended", round: 2, actorId: null, payload: {} },
          ],
        });
        const withReason = (await h.events.get(record.id, 2))!;
        expect(withReason).toEqual(out.events[0]);
        expect(withReason).toMatchObject({ seq: 2, type: "npc_decision", round: 2, actorId: "p4", payload, reason: "Attacking Chad: 78% win chance" });
        expect(withReason.createdAt).toEqual(new Date(record.createdAt.getTime() + 1000));
        expect("commentary" in withReason).toBe(false);

        const without = (await h.events.get(record.id, 3))!;
        expect(without).toMatchObject({ actorId: null, payload: {} });
        expect("reason" in without).toBe(false);
        expect(await h.events.get(record.id, 99)).toBeNull();
        expect(await h.events.get("doesNotExist", 1)).toBeNull();
      });
    });

    // ================================================================ commentary

    describe("commentary", () => {
      async function gameWithBattle() {
        const { game, record } = await storeNewGame();
        const out = await h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("battle_round", 1), ev("battle_round", 2)] });
        return { game, record: out.record };
      }

      it("is attached once to one event", async () => {
        const { record } = await gameWithBattle();
        expect(await h.events.attachCommentary(record.id, 2, "  The dice favour the bold!  ", "template")).toBe(true);
        expect((await h.events.get(record.id, 2))!.commentary).toBe("The dice favour the bold!");
        expect(await h.events.attachCommentary(record.id, 2, "A second opinion", "template")).toBe(false);
        expect((await h.events.get(record.id, 2))!.commentary).toBe("The dice favour the bold!");
        expect("commentary" in (await h.events.get(record.id, 3))!).toBe(false);
      });

      it("records who wrote it, and refuses a source that is not ai or template", async () => {
        const { record } = await gameWithBattle();
        expect(await h.events.attachCommentary(record.id, 2, "Written by a machine.", "ai")).toBe(true);
        expect(await h.events.attachCommentary(record.id, 3, "Written by a template.", "template")).toBe(true);
        expect((await h.events.get(record.id, 2))!.commentarySource).toBe("ai");
        expect((await h.events.get(record.id, 3))!.commentarySource).toBe("template");
        expect("commentarySource" in (await h.events.get(record.id, 1))!).toBe(false); // no commentary, no source
        await expect(h.events.attachCommentary(record.id, 1, "Hello", "human" as never)).rejects.toBeInstanceOf(InvalidEventError);
        await expect(h.events.attachCommentary(record.id, 1, "Hello", undefined as never)).rejects.toBeInstanceOf(InvalidEventError);
        const untouched = (await h.events.get(record.id, 1))!;
        expect("commentary" in untouched || "commentarySource" in untouched).toBe(false);
        expect(await h.events.attachCommentary(record.id, 2, "A second opinion", "template")).toBe(false);
        expect((await h.events.get(record.id, 2))!.commentarySource).toBe("ai"); // the first source is kept with the first text
      });

      it("never changes the game record", async () => {
        const { record } = await gameWithBattle();
        h.clock.advance(60_000);
        await h.events.attachCommentary(record.id, 2, "Boom.", "template");
        await h.events.attachCommentary(record.id, 3, "Bang.", "template");
        expect(await h.games.find(record.id)).toEqual(record); // same revision, same updatedAt, same snapshot
      });

      it("does not make a save that is already under way fail", async () => {
        const { game, record } = await gameWithBattle();
        const loadedRevision = record.revision; // the service loaded the game here
        await h.events.attachCommentary(record.id, 2, "Meanwhile, a commentator speaks.", "template");
        const out = await h.games.save({ gameId: record.id, expectedRevision: loadedRevision, game, newEvents: [ev("turn_ended", 9)] });
        expect(out.record.revision).toBe(loadedRevision + 1);
      });

      it("survives later saves", async () => {
        const { game, record } = await gameWithBattle();
        await h.events.attachCommentary(record.id, 2, "Remember me.", "template");
        await h.games.save({ gameId: record.id, expectedRevision: record.revision, game, newEvents: [ev("turn_ended", 9)] });
        expect((await h.events.get(record.id, 2))!.commentary).toBe("Remember me.");
      });

      it("refuses an event that does not exist", async () => {
        const { record } = await gameWithBattle();
        await expect(h.events.attachCommentary(record.id, 99, "Hello", "template")).rejects.toBeInstanceOf(EventNotFoundError);
        await expect(h.events.attachCommentary("doesNotExist", 1, "Hello", "template")).rejects.toBeInstanceOf(EventNotFoundError);
      });

      it("refuses empty or over-long text and leaves the event as it was", async () => {
        const { record } = await gameWithBattle();
        for (const text of ["", "   ", "x".repeat(MAX_COMMENTARY_LENGTH + 1)]) {
          await expect(h.events.attachCommentary(record.id, 2, text, "template")).rejects.toBeInstanceOf(InvalidEventError);
        }
        expect("commentary" in (await h.events.get(record.id, 2))!).toBe(false);
        expect(await h.events.attachCommentary(record.id, 2, "x".repeat(MAX_COMMENTARY_LENGTH), "template")).toBe(true);
      });
    });

    // ================================================================ the AI-call counter

    describe("the AI commentary counter", () => {
      it("starts at 0, grows by what each save plans, and is kept by saves that plan nothing", async () => {
        const { game, record } = await storeNewGame();
        expect(record.aiCommentaryCalls).toBe(0);
        const first = await h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("turn_ended", 1)], aiCommentaryCalls: 3 });
        expect(first.record.aiCommentaryCalls).toBe(3);
        const second = await h.games.save({ gameId: record.id, expectedRevision: 2, game, newEvents: [ev("turn_ended", 2)] });
        expect(second.record.aiCommentaryCalls).toBe(3);
        const third = await h.games.save({ gameId: record.id, expectedRevision: 3, game, newEvents: [ev("turn_ended", 3)], aiCommentaryCalls: 2 });
        expect(third.record.aiCommentaryCalls).toBe(5);
        expect((await h.games.find(record.id))!.aiCommentaryCalls).toBe(5);
        expect((await h.games.load(record.id)).record.aiCommentaryCalls).toBe(5);
      });

      it("is changed in the same save as the move, so a refused save leaves it alone", async () => {
        const { game, record } = await storeNewGame();
        await h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("turn_ended", 1)], aiCommentaryCalls: 2 });
        await expect(
          h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("turn_ended", 2)], aiCommentaryCalls: 4 }),
        ).rejects.toBeInstanceOf(GameConflictError);
        expect((await h.games.find(record.id))!.aiCommentaryCalls).toBe(2);
      });

      it("refuses a number that is negative or not whole, and changes nothing", async () => {
        const { game, record } = await storeNewGame();
        for (const bad of [-1, 1.5, Number.NaN]) {
          await expect(h.games.save({ gameId: record.id, expectedRevision: 1, game, newEvents: [ev("turn_ended", 1)], aiCommentaryCalls: bad })).rejects.toThrow();
        }
        expect((await h.games.find(record.id))!.revision).toBe(1);
        expect((await h.games.find(record.id))!.aiCommentaryCalls).toBe(0);
      });
    });

    // ================================================================ countries

    describe("countries", () => {
      it("lists all 234 in the order of the source list, and finds one by code", async () => {
        const expected = loadCountryRecords();
        await h.seedCountries(expected);
        const all = await h.countries.list();
        expect(all).toHaveLength(234);
        expect(all).toEqual(expected);
        expect(all[0]).toMatchObject({ code: "IN", sourceRank: 1, soldierValue: 9 });

        expect(await h.countries.get("ZA")).toMatchObject({ name: "South Africa", soldierValue: 5, continent: "Africa" });
        expect(await h.countries.get("VA")).toMatchObject({ name: "Vatican City", sourceName: "Holy See", soldierValue: 1 });
        expect(await h.countries.get("XX")).toBeNull();
      });

      it("is empty before the seed has run", async () => {
        expect(await h.countries.list()).toEqual([]);
        expect(await h.countries.get("ZA")).toBeNull();
      });
    });

    // ================================================================ whole games

    describe("whole games", () => {
      it("a played game, saved after every turn, always loads back identical with its events in order", async () => {
        const random = new SeededRandomSource(2024);
        const game = Game.create(setups(), random);
        const { record: first } = await h.games.create({ ownerUid: "u1", ownerName: "Ada", game, initialEvents: [created()] });
        let record = first;
        const expectedTotal = game.countries().reduce((sum, c) => sum + c.soldiers, 0);
        const player = new StandInPlayer(new RulesService(), random, new BattleEngine(new DiceRoller(new SeededRandomSource(7))), expectedTotal, () => {});

        let turns = 0;
        while (!game.isOver && turns < 40) {
          player.playTurn(game);
          turns += 1;
          const out = await h.games.save({ gameId: record.id, expectedRevision: record.revision, game, newEvents: [ev("turn_ended", turns)] });
          record = out.record;

          const loaded = await h.games.load(record.id);
          expect(loaded.game.snapshot()).toEqual(game.snapshot());
          expect(loaded.record).toMatchObject(liveFacts(game));
          expect(loaded.record.revision).toBe(turns + 1);
          expect(loaded.record.lastSeq).toBe(turns + 1);
        }
        expect(turns).toBeGreaterThan(5);
        const page = await h.events.listAfter(record.id, 0, 500);
        expect(page.events.map((e) => e.seq)).toEqual(Array.from({ length: turns + 1 }, (_, i) => i + 1));
      });
    });
  });
}
