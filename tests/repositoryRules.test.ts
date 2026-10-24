import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Game } from "@/domain/Game";
import {
  EVENT_TYPES,
  EventSequenceError,
  GameConflictError,
  MAX_COMMENTARY_LENGTH,
  MAX_EVENTS_PER_SAVE,
  MAX_EVENT_PAYLOAD_BYTES,
  MAX_GAMES_LISTED,
  TooManyEventsError,
  creationFacts,
  eventId,
  liveFacts,
  newGameRecord,
  planListQuery,
  recordAfterSave,
  requiredIndex,
  stampEvents,
  toListItem,
  validateCommentary,
  validateNewEvents,
} from "@/domain/ports";
import type { IndexSpec, NewEvent } from "@/domain/ports";
import { conquer, newGame, setOwner, setSoldiers, tweak } from "./helpers/games";

// The rules every repository shares, and the check that the indexes match the query.

const ev = (extra: Partial<NewEvent> = {}): NewEvent => ({ type: "turn_ended", round: 1, actorId: "p0", payload: { n: 1 }, ...extra });

describe("event ids", () => {
  it("are zero-padded, so alphabetical order is numeric order", () => {
    expect(eventId(1)).toBe("000001");
    expect(eventId(42)).toBe("000042");
    expect(eventId(999_999)).toBe("999999");
    const ids = [999, 1000, 5, 100_000, 20].map(eventId);
    expect([...ids].sort()).toEqual([...ids].sort((a, b) => Number(a) - Number(b)));
  });

  it("refuse numbers that are not whole, below 1, or too big for the padding", () => {
    for (const seq of [0, -1, 1.5, Number.NaN, 1_000_000]) expect(() => eventId(seq)).toThrow(RangeError);
  });
});

describe("validateNewEvents", () => {
  it("accepts every event type and ordinary plain data", () => {
    expect(() =>
      validateNewEvents(
        EVENT_TYPES.map((type) => ev({ type, payload: { list: [1, 2], map: { a: null, b: "x", c: true, d: 1.5 }, items: [{ x: 1 }] } })),
      ),
    ).not.toThrow();
    expect(() => validateNewEvents([])).not.toThrow();
  });

  it("names the cap as a constant and says which one was exceeded", () => {
    expect(MAX_EVENTS_PER_SAVE).toBe(400);
    expect(() => validateNewEvents(Array.from({ length: MAX_EVENTS_PER_SAVE }, () => ev()))).not.toThrow();
    const error = (() => {
      try {
        validateNewEvents(Array.from({ length: MAX_EVENTS_PER_SAVE + 1 }, () => ev()));
      } catch (e) {
        return e as TooManyEventsError;
      }
    })();
    expect(error).toBeInstanceOf(TooManyEventsError);
    expect(error!.message).toBe("A single save can hold at most 400 events, but this one has 401. Split the work into smaller saves.");
  });

  it("refuses data Firestore cannot store, saying where", () => {
    const refused: [string, NewEvent, RegExp][] = [
      ["list in a list", ev({ payload: { dice: [[1], [2]] } }), /payload\.dice\[0\] is a list directly inside a list/],
      ["undefined", ev({ payload: { a: { b: undefined } } }), /payload\.a\.b is undefined/],
      ["NaN", ev({ payload: { n: Number.NaN } }), /not a finite number/],
      ["Infinity", ev({ payload: { n: Infinity } }), /not a finite number/],
      ["a Date", ev({ payload: { when: new Date() } }), /not plain data/],
      ["a function", ev({ payload: { f: () => 1 } as never }), /not plain data/],
      ["a reserved field name", ev({ payload: { __name__: 1 } }), /reserved or empty field name/],
      ["an empty field name", ev({ payload: { "": 1 } }), /reserved or empty field name/],
      ["too deep", ev({ payload: JSON.parse("{" + '"a":{'.repeat(25) + "}".repeat(26)) }), /nested more than 20 levels/],
      ["too big", ev({ payload: { text: "x".repeat(MAX_EVENT_PAYLOAD_BYTES) } }), /more than the limit/],
      ["an unknown type", ev({ type: "party" as never }), /unknown type "party"/],
      ["round 0", ev({ round: 0 }), /round of at least 1/],
      ["a blank reason", ev({ reason: "  " }), /reason that is empty/],
      ["a payload that is a list", ev({ payload: [] as never }), /payload that is an object/],
      ["an actor that is an empty string", ev({ actorId: "" }), /actorId/],
    ];
    for (const [label, event, message] of refused) {
      expect(() => validateNewEvents([ev(), event]), label).toThrow(message);
    }
  });

  it("can insist that the first event is game_created", () => {
    expect(() => validateNewEvents([ev()], { firstMustBeGameCreated: true })).toThrow(/game_created/);
    expect(() => validateNewEvents([], { firstMustBeGameCreated: true })).toThrow(/game_created/);
    expect(() => validateNewEvents([ev({ type: "game_created", actorId: null })], { firstMustBeGameCreated: true })).not.toThrow();
  });
});

describe("validateCommentary", () => {
  it("trims, and refuses empty or over-long text", () => {
    expect(validateCommentary("  Hello  ")).toBe("Hello");
    expect(validateCommentary("x".repeat(MAX_COMMENTARY_LENGTH))).toHaveLength(MAX_COMMENTARY_LENGTH);
    for (const bad of ["", "   ", "x".repeat(MAX_COMMENTARY_LENGTH + 1), 5, null, undefined]) {
      expect(() => validateCommentary(bad)).toThrow();
    }
  });
});

describe("stampEvents", () => {
  it("numbers events from the given number, copies the payload, and leaves out absent fields", () => {
    const now = new Date("2026-11-01T10:00:00.000Z");
    const payload = { n: 1 };
    const stamped = stampEvents([ev({ payload }), ev({ reason: "because" })], 5, now);
    expect(stamped.map((e) => e.seq)).toEqual([5, 6]);
    expect(stamped[0].createdAt).toEqual(now);
    expect(stamped[0].payload).toEqual(payload);
    expect(stamped[0].payload).not.toBe(payload);
    expect("reason" in stamped[0]).toBe(false);
    expect(stamped[1].reason).toBe("because");
    expect(stamped.every((e) => !("commentary" in e))).toBe(true);
  });
});

describe("the facts copied from a game (derived in one place)", () => {
  it("creationFacts: the human's starting country and all ten names, lower case", () => {
    expect(creationFacts(newGame())).toEqual({
      humanPlayerId: "p3",
      humanCountryCode: "c3",
      humanCountryName: "Country 3",
      countryNames: Array.from({ length: 10 }, (_, i) => `country ${i}`),
    });
  });

  it("creationFacts refuses a game where the human does not own exactly one country", () => {
    expect(() => creationFacts(tweak(newGame(), (s) => setOwner(s, "c4", "p3")))).toThrow(/exactly one country/);
  });

  it("liveFacts follow the game, including its end", () => {
    const game = newGame(2);
    expect(liveFacts(game)).toEqual({ status: "in_progress", round: 1, currentPlayerId: "p2", winnerId: null });
    const lost = tweak(newGame(), (s) => {
      for (let i = 1; i <= 9; i++) if (i !== 3) setOwner(s, `c${i}`, "p0");
      setSoldiers(s, "c0", 5);
      setSoldiers(s, "c3", 1);
    });
    conquer(lost, "c0", "c3");
    expect(liveFacts(lost)).toMatchObject({ status: "lost", winnerId: "p0" });
  });

  it("newGameRecord and recordAfterSave build the record from the snapshot, with the right counters", () => {
    const t0 = new Date("2026-11-01T10:00:00.000Z");
    const t1 = new Date("2026-11-01T10:05:00.000Z");
    const game = newGame();
    const record = newGameRecord({ id: "g1", ownerUid: "u1", ownerName: "Ada", game, eventCount: 3, now: t0 });
    expect(record).toMatchObject({ id: "g1", revision: 1, lastSeq: 3, createdAt: t0, updatedAt: t0, snapshot: game.snapshot() });

    game.endTurn();
    const next = recordAfterSave(record, game, 2, t1);
    expect(next).toMatchObject({ revision: 2, lastSeq: 5, createdAt: t0, updatedAt: t1, currentPlayerId: "p1" });
    expect(next.snapshot).toEqual(game.snapshot());
    expect(next.humanCountryCode).toBe(record.humanCountryCode);
    expect(record.revision).toBe(1); // the old record is not changed
  });

  it("toListItem drops only the snapshot", () => {
    const record = newGameRecord({ id: "g1", ownerUid: "u1", ownerName: "Ada", game: newGame(), eventCount: 1, now: new Date() });
    const item = toListItem(record);
    expect("snapshot" in item).toBe(false);
    expect(Object.keys(item).sort()).toEqual(Object.keys(record).filter((k) => k !== "snapshot").sort());
  });
});

describe("the errors read well", () => {
  it("a conflict says what to do", () => {
    const error = new GameConflictError("g1", 3, 5);
    expect(error.message).toBe("This game changed since it was loaded (expected revision 3, found 5). Please retry.");
    expect(new EventSequenceError("g1", 7).message).toMatch(/from event 7.*Nothing was saved/);
  });
});

// ------------------------------------------------------------------------------------------------
// The indexes in firestore.indexes.json must match the queries the code really runs.

describe("firestore.indexes.json matches the 'my games' query", () => {
  const file = JSON.parse(readFileSync(new URL("../firestore.indexes.json", import.meta.url), "utf8")) as { indexes: IndexSpec[] };
  const key = (spec: IndexSpec) => JSON.stringify({ g: spec.collectionGroup, s: spec.queryScope, f: spec.fields.map((f) => [f.fieldPath, f.order]) });

  const variants = [
    { label: "all my games", plan: planListQuery("u1") },
    { label: "only in_progress", plan: planListQuery("u1", { status: "in_progress" }) },
    { label: "only won", plan: planListQuery("u1", { status: "won" }) },
    { label: "only lost", plan: planListQuery("u1", { status: "lost" }) },
    { label: "with a limit", plan: planListQuery("u1", { limit: 10 }) },
  ];

  it("every query listForOwner can run has exactly the index it needs", () => {
    const inFile = new Set(file.indexes.map(key));
    for (const { label, plan } of variants) {
      expect(inFile.has(key(requiredIndex(plan))), `no index for: ${label}`).toBe(true);
    }
  });

  it("there are no unused indexes in the file", () => {
    const needed = new Set(variants.map((v) => key(requiredIndex(v.plan))));
    expect(new Set(file.indexes.map(key))).toEqual(needed);
    expect(file.indexes).toHaveLength(2);
  });

  it("the query is: this owner's games, optionally one status, newest first, at most MAX_GAMES_LISTED", () => {
    expect(planListQuery("u1")).toEqual({
      collection: "games",
      filters: [{ field: "ownerUid", op: "==", value: "u1" }],
      orderBy: [{ field: "createdAt", direction: "desc" }],
      limit: MAX_GAMES_LISTED,
    });
    expect(planListQuery("u1", { status: "won" }).filters).toEqual([
      { field: "ownerUid", op: "==", value: "u1" },
      { field: "status", op: "==", value: "won" },
    ]);
  });

  it("the plan refuses a blank owner and a bad limit", () => {
    expect(() => planListQuery("")).toThrow(RangeError);
    for (const limit of [0, 101, 1.5]) expect(() => planListQuery("u1", { limit })).toThrow(RangeError);
  });
});

describe("a Game still comes back identical through the record helpers", () => {
  it("snapshot in, snapshot out", () => {
    const game = newGame(5);
    const record = newGameRecord({ id: "g1", ownerUid: "u1", ownerName: "Ada", game, eventCount: 1, now: new Date() });
    expect(Game.fromSnapshot(structuredClone(record.snapshot)).snapshot()).toEqual(game.snapshot());
  });
});
