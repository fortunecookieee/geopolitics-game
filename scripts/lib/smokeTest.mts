import { isDeepStrictEqual } from "node:util";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { Game, type PlayerSetup } from "@/domain/Game";
import {
  EventSequenceError,
  GameConflictError,
  type CountryRecord,
  type CountryRepository,
  type EventRepository,
  type EventType,
  type GameRecord,
  type GameRepository,
  type NewEvent,
} from "@/domain/ports";
import { redact } from "@/lib/redact";
import { SMOKE_USAGE, SmokeUsageError, parseSmokeArgs } from "./smokeCli.mts";
import { SMOKE_OWNER, SMOKE_OWNER_NAME, SmokeSupport } from "./smokeSupport.mts";
import { confirmProjectId, type ScriptIo, type ScriptTarget } from "./targets.mts";

// The live smoke test (task 3.6). It uses the real repositories to create, read, save, list and page through
// throwaway games, then deletes them. Everything it needs from the outside (printing, asking, connecting,
// the network) is handed in, so the whole script can be rehearsed on the emulator.

export interface Repositories {
  games: GameRepository;
  events: EventRepository;
  countries: CountryRepository;
}

/** What the script needs from the guarded support class. Tests pass a faulty one to prove a failed clean-up is reported. */
export type SupportApi = Pick<SmokeSupport, "findLeftovers" | "deleteGame" | "plantStrayEvent">;

export interface SmokeDeps {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  io: ScriptIo;
  connect: (env: Record<string, string | undefined>) => Promise<ScriptTarget>;
  /** Defaults to the real Firestore repositories. Tests pass wrapped ones to inject faults. */
  makeRepositories?: (target: ScriptTarget) => Promise<Repositories>;
  /** Defaults to the guarded `SmokeSupport`. */
  makeSupport?: (target: ScriptTarget) => SupportApi;
  /** Defaults to the global fetch. Used only for the "stranger's view" checks. */
  fetch?: typeof fetch;
}

const SECRET_NAMES = ["FIREBASE_ADMIN_PRIVATE_KEY", "FIREBASE_ADMIN_CLIENT_EMAIL", "GEMINI_API_KEY", "NEXT_PUBLIC_FIREBASE_API_KEY"];
const PAGE = 50;
const TOTAL_EVENTS = 120;

const STEPS = [
  "check that no throwaway games are left over from an earlier run",
  "read the 234 countries and compare them with the data files (read only)",
  "create game A and read it back as an identical Game",
  "save a move: new revision, new event number",
  "refuse a save made from an old revision, changing nothing",
  "two simultaneous saves of the same revision: exactly one wins",
  `write about ${TOTAL_EVENTS} events and read them back in pages of ${PAGE}, in order`,
  "attach commentary once, and refuse a second time, leaving the game untouched",
  "create game B, make it lost, then list the owner's games: newest first, with both status filters (uses both indexes)",
  "a save that collides with a stray event is refused and leaves nothing half-written",
  "a stranger's view of the deployed rules, signed out: what they can and cannot do",
  "delete every throwaway game and its events, and check that nothing is left",
];

const plural = (n: number, word: string, many: string = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const these = (n: number, word: string) => (n === 1 ? `this 1 ${word}` : `these ${n} ${word}s`);

/** Runs the smoke test. Returns the exit code: 0 passed, 1 failed or cancelled, 2 wrong usage. */
export async function runSmoke(deps: SmokeDeps): Promise<number> {
  const { io, env } = deps;
  let options;
  try {
    options = parseSmokeArgs(deps.argv);
  } catch (error) {
    if (error instanceof SmokeUsageError) {
      io.log(`${error.message}\n\n${SMOKE_USAGE}`);
      return 2;
    }
    throw error;
  }
  if (options.help) {
    io.log(SMOKE_USAGE);
    return 0;
  }
  if (options.mode === "preview") return preview(io);

  let target: ScriptTarget | undefined;
  try {
    target = await deps.connect(env);
    return options.mode === "cleanup" ? await cleanupOnly(target, io, deps.makeSupport?.(target) ?? new SmokeSupport(target.db)) : await run(deps, target);
  } catch (error) {
    const secrets = SECRET_NAMES.map((name) => env[name]).filter((v): v is string => Boolean(v));
    io.log(`\nSmoke test failed: ${redact(error instanceof Error ? error.message : String(error), secrets)}`);
    return 1;
  } finally {
    await target?.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------------------------- preview

function preview(io: ScriptIo): number {
  io.log("LIVE SMOKE TEST: PREVIEW (connects to nothing, reads nothing, writes nothing)");
  io.log("");
  io.log("With --run it would do these steps, against the target database:");
  STEPS.forEach((title, i) => io.log(`  ${i + 1}. ${title}`));
  io.log("");
  io.log(`Throwaway data: games owned by "${SMOKE_OWNER}" (display name "${SMOKE_OWNER_NAME}"), about ${TOTAL_EVENTS} events, all deleted at the end.`);
  io.log("It never touches users, never changes countries (it only reads them), and the clean-up can only delete games owned by the smoke-test owner.");
  io.log("Budget: roughly 300 writes and a few hundred reads (the free quota is 20,000 writes and 50,000 reads a day).");
  io.log("");
  io.log("Nothing was done. Next: npm run smoke:live -- --run   (on a real project it asks you to type the project ID first)");
  return 0;
}

// ---------------------------------------------------------------------------------------------- helpers

function smokeSetups(records: readonly CountryRecord[]): PlayerSetup[] {
  return records.slice(0, 10).map((c, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    isHuman: i === 0,
    country: { code: c.code, name: c.name, soldierValue: c.soldierValue },
  }));
}

/** The same game, after another player has conquered the human's only country: the human is out, so the game is lost. */
function makeLostGame(base: Game): Game {
  const snap = base.snapshot();
  const human = snap.players.find((p) => p.isHuman)!;
  const attacker = snap.players.find((p) => !p.isHuman)!;
  const humanCountry = snap.countries.find((c) => c.ownerId === human.id)!;
  const attackerCountry = snap.countries.find((c) => c.ownerId === attacker.id)!;
  snap.currentSeat = snap.players.findIndex((p) => p.id === attacker.id);
  humanCountry.soldiers = 1;
  attackerCountry.soldiers = 5;
  snap.pendingReinforcements = 0;
  snap.hasAttackedThisTurn = false;
  snap.activeAttack = null;
  const game = Game.fromSnapshot(snap);
  game.beginAttack(attackerCountry.code, humanCountry.code);
  game.applyBattleRound(attackerCountry.code, humanCountry.code, 0, 1);
  game.resolveConquest(attackerCountry.code, humanCountry.code);
  return game;
}

const ev = (type: EventType, n: number): NewEvent => ({ type, round: 1, actorId: "p0", payload: { n, smokeTest: true } });
const many = (count: number, from: number): NewEvent[] => Array.from({ length: count }, (_, i) => ev("battle_round", from + i));

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function randomGameId(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(20)), (b) => alphabet[b % alphabet.length]).join("");
}

// ---------------------------------------------------------------------------------------------- the run

async function run(deps: SmokeDeps, target: ScriptTarget): Promise<number> {
  const { io, env } = deps;
  const real = target.kind === "real";
  const secrets = SECRET_NAMES.map((name) => env[name]).filter((v): v is string => Boolean(v));
  const started = Date.now();

  io.log("LIVE SMOKE TEST: RUN");
  io.log("");
  io.log(`TARGET: ${target.label}`);
  io.log("");

  if (real && !(await confirmProjectId(io, target, `run the smoke test: create throwaway games owned by ${SMOKE_OWNER}, then delete them`))) return 1;

  const repos = deps.makeRepositories ? await deps.makeRepositories(target) : await defaultRepositories(target);
  const support = deps.makeSupport?.(target) ?? new SmokeSupport(target.db);
  const doFetch = deps.fetch ?? fetch;

  let passed = 0;
  let failed = 0;
  let skipped = 0;
  const problems: string[] = [];
  const createdIds: string[] = [];
  const ctx: { a?: GameRecord; aGame?: Game; b?: GameRecord; aBefore?: GameRecord; game?: Game } = {};

  const step = async (name: string, work: () => Promise<string | void>, needs: (keyof typeof ctx)[] = []) => {
    const missing = needs.filter((k) => ctx[k] === undefined);
    if (missing.length > 0) {
      skipped += 1;
      io.log(`  - ${name}\n      skipped: an earlier step it depends on did not complete`);
      return;
    }
    try {
      const detail = await work();
      passed += 1;
      io.log(`  ok   ${name}${detail ? `  (${detail})` : ""}`);
    } catch (error) {
      failed += 1;
      const message = redact(error instanceof Error ? error.message : String(error), secrets).split("\n")[0];
      problems.push(`${name}: ${message}`);
      io.log(`  FAIL ${name}\n      ${message}`);
    }
  };

  const records = loadCountryRecords();
  io.log("Steps:");

  // ---- 0. leftovers
  let leftovers: string[] = [];
  await step(STEPS[0], async () => {
    leftovers = await support.findLeftovers();
    expect(leftovers.length === 0, `${plural(leftovers.length, "throwaway game")} from an earlier run ${leftovers.length === 1 ? "is" : "are"} still there (${leftovers.join(", ")}). Run: npm run smoke:live -- --cleanup-only`);
  });
  if (failed > 0) {
    io.log("");
    io.log("SMOKE TEST NOT RUN: clear the leftovers first. Nothing was created.");
    return 1;
  }

  // ---- 1. countries
  await step(STEPS[1], async () => {
    let list = await repos.countries.list();
    let note = "";
    if (target.kind === "emulator" && list.length === 0) {
      const { FirestoreCountrySeeder } = await import("./FirestoreCountrySeeder.mts");
      await new FirestoreCountrySeeder(target.db).write(records);
      list = await repos.countries.list();
      note = ", emulator only: seeded them first";
    }
    expect(list.length === records.length, `the countries collection holds ${list.length} documents, expected ${records.length}`);
    expect(isDeepStrictEqual(list, records), "the countries differ from the data files");
    return `${list.length} identical${note}`;
  });

  // ---- 2. create A
  const events: NewEvent[] = [{ type: "game_created", round: 1, actorId: null, payload: { smokeTest: true } }];
  await step(STEPS[2], async () => {
    const game = Game.create(smokeSetups(records));
    const saved = await repos.games.create({ ownerUid: SMOKE_OWNER, ownerName: SMOKE_OWNER_NAME, game, initialEvents: events });
    createdIds.push(saved.record.id);
    ctx.a = saved.record;
    ctx.aGame = game;
    expect(/^[A-Za-z0-9]{20}$/.test(saved.record.id), `the game id "${saved.record.id}" is not a 20-character auto-id`);
    expect(saved.record.revision === 1 && saved.record.lastSeq === 1, "a new game should be revision 1 with one event");
    expect(saved.record.ownerUid === SMOKE_OWNER, "the owner was not stored");
    const loaded = await repos.games.load(saved.record.id);
    expect(isDeepStrictEqual(loaded.game.snapshot(), game.snapshot()), "the game that came back is not identical");
    expect(isDeepStrictEqual(loaded.record, saved.record), "the record that came back is not identical");
    return `id ${saved.record.id.slice(0, 4)}…`;
  });

  // ---- 3. save a move
  await step(
    STEPS[3],
    async () => {
      const game = ctx.aGame!;
      game.endTurn();
      const out = await repos.games.save({ gameId: ctx.a!.id, expectedRevision: ctx.a!.revision, game, newEvents: [ev("turn_ended", 1)] });
      expect(out.record.revision === 2, `revision should be 2, is ${out.record.revision}`);
      expect(out.events.map((e) => e.seq).join() === "2", "the new event should be number 2");
      expect(out.record.currentPlayerId === game.currentPlayerId, "the copied current player is wrong");
      expect(isDeepStrictEqual(await repos.games.find(ctx.a!.id), out.record), "what was stored differs from what save returned");
      ctx.a = out.record;
      return "revision 2";
    },
    ["a"],
  );

  // ---- 4. stale revision
  await step(
    STEPS[4],
    async () => {
      const before = await repos.games.find(ctx.a!.id);
      const error = await repos.games
        .save({ gameId: ctx.a!.id, expectedRevision: 1, game: ctx.aGame!, newEvents: [ev("turn_ended", 2)] })
        .then(() => null, (e: unknown) => e);
      expect(error instanceof GameConflictError, "a stale revision was not refused with a GameConflictError");
      expect(isDeepStrictEqual(await repos.games.find(ctx.a!.id), before), "a refused save changed the game");
    },
    ["a"],
  );

  // ---- 5. race
  await step(
    STEPS[5],
    async () => {
      const first = Game.fromSnapshot(ctx.aGame!.snapshot());
      const second = Game.fromSnapshot(ctx.aGame!.snapshot());
      first.endTurn();
      second.endTurn();
      second.endTurn();
      const revision = ctx.a!.revision;
      const results = await Promise.allSettled([
        repos.games.save({ gameId: ctx.a!.id, expectedRevision: revision, game: first, newEvents: [ev("turn_ended", 3)] }),
        repos.games.save({ gameId: ctx.a!.id, expectedRevision: revision, game: second, newEvents: [ev("turn_ended", 4)] }),
      ]);
      const winners = results.filter((r) => r.status === "fulfilled");
      const losers = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
      expect(winners.length === 1 && losers.length === 1, `expected exactly one winner, got ${winners.length} winners and ${losers.length} losers`);
      expect(losers[0].reason instanceof GameConflictError, "the loser was not refused with a GameConflictError");
      const stored = (await repos.games.find(ctx.a!.id))!;
      expect(stored.revision === revision + 1, "the revision did not go up by exactly one");
      ctx.a = stored;
      ctx.aGame = (await repos.games.load(ctx.a.id)).game;
      return "one winner, one refused";
    },
    ["a"],
  );

  // ---- 6. ~120 events, in pages
  await step(
    STEPS[6],
    async () => {
      let record = ctx.a!;
      let next = 100;
      while (record.lastSeq < TOTAL_EVENTS) {
        const count = Math.min(PAGE, TOTAL_EVENTS - record.lastSeq);
        record = (await repos.games.save({ gameId: record.id, expectedRevision: record.revision, game: ctx.aGame!, newEvents: many(count, next) })).record;
        next += count;
      }
      ctx.a = record;
      expect(record.lastSeq === TOTAL_EVENTS, `expected ${TOTAL_EVENTS} events, the record says ${record.lastSeq}`);
      const seen: number[] = [];
      const flags: boolean[] = [];
      let after = 0;
      for (let guard = 0; guard < 10; guard++) {
        const page = await repos.events.listAfter(record.id, after, PAGE);
        expect(page.events.length <= PAGE, "a page was larger than asked for");
        seen.push(...page.events.map((e) => e.seq));
        flags.push(page.hasMore);
        after = page.nextAfterSeq;
        if (!page.hasMore) break;
      }
      expect(isDeepStrictEqual(seen, Array.from({ length: TOTAL_EVENTS }, (_, i) => i + 1)), "the events did not come back as 1, 2, 3 ... with no gaps or repeats");
      expect(isDeepStrictEqual(flags, [true, true, false]), `expected 3 pages, the "more" flags were ${JSON.stringify(flags)}`);
      return `${TOTAL_EVENTS} events, 3 pages`;
    },
    ["a", "aGame"],
  );

  // ---- 7. commentary
  await step(
    STEPS[7],
    async () => {
      const before = await repos.games.find(ctx.a!.id);
      expect((await repos.events.attachCommentary(ctx.a!.id, 5, "A smoke-test commentary line.", "template")) === true, "the first attach should have returned true");
      expect((await repos.events.attachCommentary(ctx.a!.id, 5, "A second line that must be refused.", "template")) === false, "the second attach should have returned false");
      expect((await repos.events.get(ctx.a!.id, 5))?.commentary === "A smoke-test commentary line.", "the first commentary was not kept");
      expect(isDeepStrictEqual(await repos.games.find(ctx.a!.id), before), "attaching commentary changed the game record");
    },
    ["a"],
  );

  // ---- 8. game B, lost, list with filters (the two indexes)
  await step(
    STEPS[8],
    async () => {
      const base = Game.create(smokeSetups(records));
      const created = await repos.games.create({ ownerUid: SMOKE_OWNER, ownerName: SMOKE_OWNER_NAME, game: base, initialEvents: events });
      createdIds.push(created.record.id);
      const lost = makeLostGame(base);
      const saved = await repos.games.save({ gameId: created.record.id, expectedRevision: 1, game: lost, newEvents: [{ type: "game_over", round: 1, actorId: "p1", payload: { smokeTest: true } }], result: { outcome: "lost", winnerId: null, winnerName: null, rounds: lost.round, conquests: 0, countriesConquered: [] } });
      ctx.b = saved.record;
      expect(saved.record.status === "lost", `game B should be lost, is ${saved.record.status}`);

      const ids = async (options?: { status?: "in_progress" | "won" | "lost" }) => (await repos.games.listForOwner(SMOKE_OWNER, options)).map((g) => g.id);
      const a = ctx.a?.id;
      expect(isDeepStrictEqual(await ids(), [saved.record.id, a]), "all games: expected game B (newer) then game A");
      expect(isDeepStrictEqual(await ids({ status: "lost" }), [saved.record.id]), "the 'lost' filter should list only game B");
      expect(isDeepStrictEqual(await ids({ status: "in_progress" }), [a]), "the 'in_progress' filter should list only game A");
      expect((await ids({ status: "won" })).length === 0, "the 'won' filter should list nothing");
      return "both composite indexes answered";
    },
    ["a"],
  );

  // ---- 9. collision
  await step(
    STEPS[9],
    async () => {
      const before = (await repos.games.find(ctx.a!.id))!;
      await support.plantStrayEvent(before.id, before.lastSeq + 2); // the new events would be lastSeq+1, +2, +3
      const error = await repos.games
        .save({ gameId: before.id, expectedRevision: before.revision, game: ctx.aGame!, newEvents: [ev("turn_ended", 7), ev("turn_ended", 8), ev("turn_ended", 9)] })
        .then(() => null, (e: unknown) => e);
      expect(error instanceof EventSequenceError, `the collision was not refused with an EventSequenceError (${error instanceof Error ? error.name : "it was allowed"})`);
      expect(isDeepStrictEqual(await repos.games.find(before.id), before), "a failed save changed the game record");
      const page = await repos.events.listAfter(before.id, before.lastSeq, 10);
      expect(isDeepStrictEqual(page.events.map((e) => e.seq), [before.lastSeq + 2]), `after the failed save the only event past ${before.lastSeq} should be the stray one, found ${JSON.stringify(page.events.map((e) => e.seq))}`);
      return "nothing half-written";
    },
    ["a"],
  );

  // ---- 10. a stranger's view of the deployed rules
  const strangers = await strangersView(target, repos, ctx, doFetch, step, io);

  // ---- 11. clean-up (always)
  io.log("");
  let gamesDeleted = 0;
  let eventsDeleted = 0;
  await step(STEPS[11], async () => {
    const stray = (await support.findLeftovers()).filter((id) => !createdIds.includes(id));
    for (const id of [...new Set([...createdIds, ...stray])]) {
      const result = await support.deleteGame(id);
      gamesDeleted += 1;
      eventsDeleted += result.eventsDeleted;
    }
    const left = await support.findLeftovers();
    expect(left.length === 0, `${plural(left.length, "throwaway game")} still left after clean-up (${left.join(", ")})`);
    expect((await Promise.all(createdIds.map((id) => repos.games.find(id)))).every((g) => g === null), "a throwaway game can still be read");
    return `${plural(gamesDeleted, "game")} and ${plural(eventsDeleted, "event")} deleted, 0 left`;
  });

  io.log("");
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  io.log(`${passed} passed, ${failed} failed, ${skipped} skipped, in ${seconds}s.`);
  const where = real ? `REAL PROJECT ${target.projectId}` : "the EMULATOR";
  if (failed === 0) {
    io.log(
      strangers === "inconclusive"
        ? `SMOKE TEST PASSED on ${where}, EXCEPT that the stranger's-view step was INCONCLUSIVE (see above): the deployed rules were not checked from outside.`
        : `SMOKE TEST PASSED on ${where}.`,
    );
    return 0;
  }
  io.log("SMOKE TEST FAILED:");
  problems.forEach((p) => io.log(`  - ${p}`));
  return 1;
}

async function defaultRepositories(target: ScriptTarget): Promise<Repositories> {
  const { FirestoreCountryRepository, FirestoreEventRepository, FirestoreGameRepository } = await import("@/data/firestore");
  return {
    games: new FirestoreGameRepository(target.db),
    events: new FirestoreEventRepository(target.db),
    countries: new FirestoreCountryRepository(target.db),
  };
}

// ---------------------------------------------------------------------------------------------- stranger's view

type Step = (name: string, work: () => Promise<string | void>, needs?: ("a" | "b" | "aBefore" | "game" | "aGame")[]) => Promise<void>;

async function strangersView(
  target: ScriptTarget,
  repos: Repositories,
  ctx: { a?: GameRecord },
  doFetch: typeof fetch,
  step: Step,
  io: ScriptIo,
): Promise<"done" | "inconclusive" | "skipped"> {
  const title = STEPS[10];
  const label = "stranger's view";
  const api = target.publicApi;
  if (!api) {
    io.log(`  -    ${title}\n      skipped: this target has no public address to ask`);
    return "skipped";
  }
  if (!ctx.a) {
    io.log(`  -    ${title}\n      skipped: an earlier step it depends on did not complete`);
    return "skipped";
  }
  const gameId = ctx.a.id;
  const before = await repos.games.find(gameId);

  /** A signed-out request. The address (which may carry the public key) is never printed. */
  async function ask(method: string, path: string, body?: unknown) {
    const url = `${api!.baseUrl}${path}${api!.apiKey ? `${path.includes("?") ? "&" : "?"}key=${encodeURIComponent(api!.apiKey)}` : ""}`;
    const response = await doFetch(url, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    let json: { error?: { status?: string; details?: { reason?: string }[] }; documents?: unknown[]; fields?: Record<string, unknown> } | null = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    return { status: response.status, errorStatus: json?.error?.status, reason: json?.error?.details?.[0]?.reason, json };
  }
  const describe = (r: { status: number; errorStatus?: string; reason?: string }) =>
    `HTTP ${r.status}${r.errorStatus ? ` ${r.errorStatus}` : ""}${r.reason ? ` (${r.reason})` : ""}`;
  /** Refused BY THE RULES: a 403 whose status is PERMISSION_DENIED and that carries no other reason (such as a blocked key). */
  const refusedByRules = (r: { status: number; errorStatus?: string; reason?: string }) => r.status === 403 && r.errorStatus === "PERMISSION_DENIED" && !r.reason;

  // The first request is the control: if even an allowed request cannot get through, the "denied" answers mean nothing.
  const control = await ask("GET", `/games/${gameId}`).catch((e: unknown) => ({ status: 0, errorStatus: undefined as string | undefined, reason: undefined as string | undefined, json: null, networkError: e }));
  const controlWorks = control.status === 200;
  if (!controlWorks && !refusedByRules(control)) {
    io.log(`  -    ${title}`);
    io.log(`      INCONCLUSIVE, not a pass: the first request (a stranger getting the smoke game) got ${control.status === 0 ? "no answer from the network" : describe(control)}, which is not a rules answer.`);
    io.log("      The public web key may be restricted, or the address unreachable. Check this by hand in the Rules Playground.");
    return "inconclusive";
  }

  await step(`${label}: can get the smoke game by its id`, async () => {
    expect(controlWorks, `the deployed rules REFUSED a stranger's get of one game (${describe(control)})`);
    expect(control.json?.fields && "ownerName" in control.json.fields, "the answer did not look like the game");
  });
  await step(`${label}: can list that game's events`, async () => {
    const r = await ask("GET", `/games/${gameId}/events?pageSize=5`);
    expect(r.status === 200 && (r.json?.documents?.length ?? 0) > 0, `expected the events (${describe(r)})`);
  });
  await step(`${label}: can list the countries`, async () => {
    const r = await ask("GET", "/countries?pageSize=3");
    expect(r.status === 200 && (r.json?.documents?.length ?? 0) === 3, `expected 3 countries (${describe(r)})`);
  });
  await step(`${label}: cannot list the games collection`, async () => {
    const r = await ask("GET", "/games?pageSize=1");
    expect(refusedByRules(r), `listing games should be refused by the rules, got ${describe(r)}`);
  });
  await step(`${label}: cannot read a user profile`, async () => {
    const r = await ask("GET", `/users/${SMOKE_OWNER}`);
    expect(refusedByRules(r), `reading a profile should be refused by the rules, got ${describe(r)}`);
  });
  await step(`${label}: cannot create, change or delete a game`, async () => {
    const fake = { fields: { ownerUid: { stringValue: SMOKE_OWNER }, status: { stringValue: "won" } } };
    const attempts: [string, string, string, unknown][] = [
      ["create", "POST", `/games?documentId=${randomGameId()}`, fake],
      ["change", "PATCH", `/games/${gameId}?updateMask.fieldPaths=status`, fake],
      ["delete", "DELETE", `/games/${gameId}`, undefined],
    ];
    for (const [what, method, path, body] of attempts) {
      const r = await ask(method, path, body);
      expect(refusedByRules(r), `a stranger's ${what} should be refused by the rules, got ${describe(r)}`);
    }
  });
  await step(`${label}: the game is exactly as it was`, async () => {
    expect(isDeepStrictEqual(await repos.games.find(gameId), before), "the game changed during the stranger's attempts");
  });
  return "done";
}

// ---------------------------------------------------------------------------------------------- clean-up only

async function cleanupOnly(target: ScriptTarget, io: ScriptIo, support: SupportApi): Promise<number> {
  io.log("LIVE SMOKE TEST: CLEAN UP");
  io.log("");
  io.log(`TARGET: ${target.label}`);
  io.log("");
  const found = await support.findLeftovers();
  if (found.length === 0) {
    io.log(`No throwaway games (owner ${SMOKE_OWNER}) found. Nothing to do.`);
    return 0;
  }
  io.log(`Found ${plural(found.length, "throwaway game")} owned by ${SMOKE_OWNER}, and nothing else will be touched:`);
  found.forEach((id) => io.log(`  games/${id}`));
  if (target.kind === "real" && !(await confirmProjectId(io, target, `DELETE ${these(found.length, "throwaway game")} and ${found.length === 1 ? "its" : "their"} events`))) return 1;
  let events = 0;
  for (const id of found) events += (await support.deleteGame(id)).eventsDeleted;
  const left = await support.findLeftovers();
  io.log(`Deleted ${plural(found.length, "game")} and ${plural(events, "event")}.`);
  if (left.length > 0) {
    io.log(`CLEAN-UP INCOMPLETE: ${plural(left.length, "game")} still there (${left.join(", ")}).`);
    return 1;
  }
  io.log("CLEAN: no throwaway games are left.");
  return 0;
}
