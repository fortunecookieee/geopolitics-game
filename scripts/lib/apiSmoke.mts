import { randomBytes } from "node:crypto";
import type { Auth as AdminAuth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { redact } from "@/lib/redact";
import { confirmProjectId, type ScriptIo } from "./targets.mts";

// The live API smoke test (task 5.10, which also folds in the skipped 4.2b). It talks to a DEPLOYED copy of the API
// over the internet, the way a browser would, with two throwaway accounts it makes itself, plays one turn, and then
// deletes everything it made. Everything it needs from the outside (printing, asking, connecting, the network) is
// handed in, so the whole script can be rehearsed on the emulators against a local copy of the API.
//
// Like the Firestore smoke test it lives in scripts/, never in src/: the app has no way to delete anything.

export const SMOKE_NAME = "Smoke API (delete me)";
export const SMOKE_OTHER_NAME = "Smoke API Other (delete me)";
/** The throwaway accounts, and only these, may be deleted by this script. */
export const SMOKE_EMAIL = /^smoke-api-[0-9a-f]{8}-(owner|other)@example\.com$/;
const GAME_ID = /^[A-Za-z0-9]{20}$/;
/** How long the commentary step waits for a line to appear on the battle round. */
const COMMENTARY_WAIT_MS = 20_000;

export interface ApiSmokeTarget {
  kind: "emulator" | "real";
  label: string;
  projectId: string;
  /** The PUBLIC web key (it is what the browser uses to sign in). Never printed. */
  apiKey: string;
  /** Where sign-up and sign-in requests go (Google's, or the Auth emulator's). */
  authBase: string;
  admin: { auth: AdminAuth; db: Firestore };
  close(): Promise<void>;
}

export interface ApiSmokeDeps {
  argv: readonly string[];
  env: Record<string, string | undefined>;
  io: ScriptIo;
  connect: (env: Record<string, string | undefined>) => Promise<ApiSmokeTarget>;
  fetch?: typeof fetch;
  /** Lets a test skip the one-second wait that the revocation check needs. */
  sleep?: (ms: number) => Promise<void>;
}

export const API_SMOKE_USAGE = [
  "Usage: npm run smoke:api -- [flags]",
  "",
  "  (no flag)            PREVIEW. Connects to nothing: lists the steps it would run.",
  "  --run --url <https://your-site.vercel.app>",
  "                       Runs the smoke test against that deployed site. On a real project it asks you to type",
  "                       the project ID first. It makes two throwaway accounts and one throwaway game, then deletes them.",
  "  --cleanup-only       Deletes throwaway accounts and games left behind by an interrupted run (asks for the project ID).",
  "  --help               Show this message.",
].join("\n");

const STEPS = [
  "a visitor with no token: reading an unknown game is 404, changing or listing games is 401 (with a Bearer challenge)",
  "make two throwaway accounts, and check a garbage token and a wrongly written header are refused (401)",
  "the first account starts a game: 201, the name comes from the verified token, no uid or email in the answer",
  "a visitor can read the game and its events, with no uid or email in them",
  "the second account is refused (403) on every move and on advance; a visitor is refused (401)",
  "the first account ends a turn: NPC turns are played and saved; the same request again is refused as stale (409)",
  "advance does nothing when it is the owner's turn, and the owner's game list shows the game",
  "the first account attacks and the commentary appears: an attack is started and rolled, then the events are polled for up to about 20 seconds until the battle round carries a commentary line and its source (ai or template)",
  "bad input is refused (unknown field 400, too large 413)",
  "a tampered token is refused (401)",
  "the second account is deleted: its old token is refused (401, not 403)",
  "the first account's sign-ins are revoked: its old token is refused (401)",
  "delete the throwaway games and accounts, and check nothing is left",
];

export interface ApiSmokeOptions {
  mode: "preview" | "run" | "cleanup";
  help: boolean;
  url?: string;
}

export class ApiSmokeUsageError extends Error {}

export function parseApiSmokeArgs(argv: readonly string[]): ApiSmokeOptions {
  let run = false;
  let cleanup = false;
  let help = false;
  let url: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--run") run = true;
    else if (arg === "--cleanup-only") cleanup = true;
    else if (arg === "--help") help = true;
    else if (arg === "--url") {
      url = argv[++i];
      if (!url || url.startsWith("-")) throw new ApiSmokeUsageError("--url needs an address after it.");
    } else if (arg.startsWith("--url=")) url = arg.slice("--url=".length);
    else throw new ApiSmokeUsageError(arg.startsWith("-") ? `Unknown flag "${arg}".` : `Unexpected argument "${arg}".`);
  }
  if (run && cleanup) throw new ApiSmokeUsageError("Use either --run or --cleanup-only, not both.");
  if (run && !url) throw new ApiSmokeUsageError("--run needs --url <the address of the deployed site>.");
  return { mode: run ? "run" : cleanup ? "cleanup" : "preview", help, url };
}

/** The site address, checked: https for a real project, and nothing after the host. Returns it without a trailing slash. */
export function checkSiteUrl(raw: string, target: Pick<ApiSmokeTarget, "kind">): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiSmokeUsageError(`"${raw}" is not a web address.`);
  }
  const local = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(url.hostname);
  if (target.kind === "real") {
    if (url.protocol !== "https:" || local) throw new ApiSmokeUsageError("Against a real project the address must be an https:// address on the internet, not this computer.");
  } else if (!local) {
    throw new ApiSmokeUsageError("Against the emulators the address must be on this computer.");
  }
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash || url.username) {
    throw new ApiSmokeUsageError("Give just the site address, for example https://your-site.vercel.app (nothing after it).");
  }
  return url.origin;
}

class Failed extends Error {}
const expect = (condition: unknown, message: string): void => {
  if (!condition) throw new Failed(message);
};

interface Answer {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  text: string;
  headers: Headers;
}

interface Account {
  uid: string;
  email: string;
  password: string;
  token: string;
}

/** Runs the smoke test. Returns the exit code: 0 passed, 1 failed or cancelled, 2 wrong usage. */
export async function runApiSmoke(deps: ApiSmokeDeps): Promise<number> {
  const { io, env } = deps;
  let options: ApiSmokeOptions;
  try {
    options = parseApiSmokeArgs(deps.argv);
  } catch (error) {
    if (error instanceof ApiSmokeUsageError) {
      io.log(`${error.message}\n\n${API_SMOKE_USAGE}`);
      return 2;
    }
    throw error;
  }
  if (options.help) {
    io.log(API_SMOKE_USAGE);
    return 0;
  }
  if (options.mode === "preview") {
    io.log("LIVE API SMOKE TEST: PREVIEW (connects to nothing, creates nothing)\n");
    io.log("With --run --url <site> it would do these steps:");
    STEPS.forEach((title, i) => io.log(`  ${i + 1}. ${title}`));
    io.log(`\nThrowaway data: two accounts (smoke-api-<random>-owner / -other @example.com, named "${SMOKE_NAME}" and "${SMOKE_OTHER_NAME}") and one game, all deleted at the end.`);
    io.log("It never touches any other user or game: it deletes only the accounts it made and games owned by them.");
    io.log("\nNothing was done. Next: npm run smoke:api -- --run --url https://your-site.vercel.app");
    return 0;
  }

  let target: ApiSmokeTarget | undefined;
  // Whatever goes wrong, these never reach the screen (also when connecting itself is what failed).
  const secrets: string[] = ["FIREBASE_ADMIN_PRIVATE_KEY", "FIREBASE_ADMIN_CLIENT_EMAIL", "GEMINI_API_KEY", "NEXT_PUBLIC_FIREBASE_API_KEY"].map((n) => env[n] ?? "");
  try {
    target = await deps.connect(env);
    secrets.push(target.apiKey);
    let base = "";
    if (options.mode === "run") base = checkSiteUrl(options.url!, target);
    io.log(options.mode === "run" ? `LIVE API SMOKE TEST: RUN\n\nTARGET: ${target.label}\nSITE:   ${base}\n` : `LIVE API SMOKE TEST: CLEAN-UP ONLY\n\nTARGET: ${target.label}\n`);
    if (target.kind === "real") {
      const what = options.mode === "run" ? "create two throwaway accounts and one throwaway game, play one turn through the deployed site, then delete them" : "delete throwaway smoke-api accounts and their games";
      const ok = await confirmProjectId(io, { kind: "real", label: target.label, projectId: target.projectId, db: target.admin.db, close: target.close }, what);
      if (!ok) return 1;
    }
    const smoke = new ApiSmoke(deps, target, base);
    return options.mode === "run" ? await smoke.run() : await smoke.cleanupOnly();
  } catch (error) {
    if (error instanceof ApiSmokeUsageError) {
      io.log(`${error.message}\n\n${API_SMOKE_USAGE}`);
      return 2;
    }
    io.log(`\nAPI smoke test failed: ${redact(error instanceof Error ? error.message : String(error), secrets.filter(Boolean))}`);
    return 1;
  } finally {
    await target?.close().catch(() => {});
  }
}

class ApiSmoke {
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly runId = randomBytes(4).toString("hex");
  private owner?: Account;
  private other?: Account;
  private gameId?: string;
  private revision = 0;
  private readonly failures: string[] = [];
  private readonly secrets: string[] = [];

  constructor(
    private readonly deps: ApiSmokeDeps,
    private readonly target: ApiSmokeTarget,
    private readonly base: string,
  ) {
    this.fetchFn = deps.fetch ?? fetch;
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  private log(line = "") {
    this.deps.io.log(redact(line, this.secrets));
  }

  // ------------------------------------------------------------------------------------------ network

  private async api(method: string, path: string, options: { token?: string; header?: string; body?: unknown; raw?: string } = {}): Promise<Answer> {
    const headers: Record<string, string> = {};
    if (options.header !== undefined) headers.authorization = options.header;
    else if (options.token) headers.authorization = `Bearer ${options.token}`;
    const hasBody = options.body !== undefined || options.raw !== undefined;
    if (hasBody) headers["content-type"] = "application/json";
    const response = await this.fetchFn(`${this.base}${path}`, {
      method,
      headers,
      body: hasBody ? (options.raw ?? JSON.stringify(options.body)) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON: the checks that care will say so */
    }
    return { status: response.status, body, text, headers: response.headers };
  }

  private async authCall(method: string, body: object): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const response = await this.fetchFn(`${this.target.authBase}/${method}?key=${encodeURIComponent(this.target.apiKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
    if (!response.ok) throw new Error(`sign-in service refused ${method}: ${json.error?.message ?? response.status}`);
    return json;
  }

  private async makeAccount(role: "owner" | "other", name: string): Promise<Account> {
    const email = `smoke-api-${this.runId}-${role}@example.com`;
    const password = randomBytes(18).toString("base64url");
    this.secrets.push(password);
    const created = await this.authCall("accounts:signUp", { email, password, returnSecureToken: true });
    await this.authCall("accounts:update", { idToken: created.idToken, displayName: name, returnSecureToken: false });
    const signedIn = await this.authCall("accounts:signInWithPassword", { email, password, returnSecureToken: true }); // a token that carries the name
    this.secrets.push(signedIn.idToken);
    return { uid: created.localId, email, password, token: signedIn.idToken };
  }

  // ------------------------------------------------------------------------------------------ steps

  private async step(title: string, body: () => Promise<void>): Promise<void> {
    try {
      await body();
      this.log(`  PASS  ${title}`);
    } catch (error) {
      const message = error instanceof Failed ? error.message : `${error instanceof Error ? error.message : String(error)}`;
      this.failures.push(title);
      this.log(`  FAIL  ${title}\n        ${redact(message, this.secrets)}`);
    }
  }

  private noPrivateData(value: unknown, what: string): void {
    const text = JSON.stringify(value);
    for (const account of [this.owner, this.other]) {
      if (!account) continue;
      expect(!text.includes(account.uid), `${what} contains a user id`);
      expect(!text.includes(account.email), `${what} contains an email address`);
      expect(!text.includes(account.token), `${what} contains a token`);
    }
    expect(!/@/.test(text), `${what} contains an @ (an email address?)`);
  }

  async run(): Promise<number> {
    const leftovers = await this.findLeftovers();
    if (leftovers.users.length > 0 || leftovers.games.length > 0) {
      this.log(`Stopped before creating anything: ${leftovers.users.length} throwaway account(s) and ${leftovers.games.length} game(s) from an earlier run are still there. Run: npm run smoke:api -- --cleanup-only`);
      return 1;
    }
    let cleaned = false;
    try {
      await this.step(STEPS[0], async () => {
        const unknown = await this.api("GET", "/api/games/AAAAAAAAAAAAAAAAAAAA");
        expect(unknown.status === 404 && unknown.body?.error === "not_found", `unknown game: expected 404 not_found, got ${unknown.status}`);
        for (const [method, path] of [["POST", "/api/games"], ["GET", "/api/games"], ["POST", "/api/games/AAAAAAAAAAAAAAAAAAAA/skip"], ["POST", "/api/games/AAAAAAAAAAAAAAAAAAAA/advance"]] as const) {
          const refused = await this.api(method, path, method === "POST" ? { body: { countryCode: "ZA" } } : {});
          expect(refused.status === 401, `${method} ${path} with no token: expected 401, got ${refused.status}`);
          expect(refused.headers.get("www-authenticate") === "Bearer", `${method} ${path}: the 401 should say "WWW-Authenticate: Bearer"`);
          expect(refused.body?.error === "unauthorized", `${method} ${path}: expected the unauthorized answer`);
        }
      });

      await this.step(STEPS[1], async () => {
        this.owner = await this.makeAccount("owner", SMOKE_NAME);
        this.other = await this.makeAccount("other", SMOKE_OTHER_NAME);
        const garbage = await this.api("POST", "/api/games", { token: "garbage.not.atoken", body: { countryCode: "ZA" } });
        expect(garbage.status === 401, `a garbage token: expected 401, got ${garbage.status}`);
        for (const header of [`bearer ${this.owner.token}`, `Basic ${this.owner.token}`, `Bearer  ${this.owner.token}`, this.owner.token]) {
          const wrong = await this.api("POST", "/api/games", { header, body: { countryCode: "ZA" } });
          expect(wrong.status === 401, `a wrongly written header: expected 401, got ${wrong.status}`);
        }
      });

      await this.step(STEPS[2], async () => {
        expect(this.owner, "the first account was not made");
        const made = await this.api("POST", "/api/games", { token: this.owner!.token, body: { countryCode: "ZA" } });
        expect(made.status === 201, `starting a game: expected 201, got ${made.status} ${made.text.slice(0, 200)}`);
        const game = made.body.game;
        expect(GAME_ID.test(game.id), "the game id does not look like a Firestore id");
        this.gameId = game.id;
        this.revision = made.body.revision;
        expect(game.countries.length === 10 && game.players.length === 10, "a game should have 10 players and 10 countries");
        expect(game.ownerName === SMOKE_NAME, `ownerName should be the verified token's name, was "${game.ownerName}"`);
        this.noPrivateData(made.body, "the new game's answer");
      });

      await this.step(STEPS[3], async () => {
        expect(this.gameId, "no game was made");
        const view = await this.api("GET", `/api/games/${this.gameId}`);
        expect(view.status === 200, `a visitor reading the game: expected 200, got ${view.status}`);
        this.noPrivateData(view.body, "the public game");
        expect(view.body.game.ownerUid === undefined, "the public game should not carry ownerUid");
        const events = await this.api("GET", `/api/games/${this.gameId}/events?after=0`);
        expect(events.status === 200 && events.body.events[0]?.type === "game_created", "the event log should start with game_created");
        this.noPrivateData(events.body, "the public events");
      });

      await this.step(STEPS[4], async () => {
        expect(this.gameId && this.other, "nothing to test against");
        const id = this.gameId!;
        const moves: [string, object][] = [
          ["reinforce", { placements: [{ code: "ZA", count: 1 }] }],
          ["transfer", { from: "ZA", to: "ZA", count: 1 }],
          ["attack/start", { from: "ZA", to: "ZA" }],
          ["attack/roll", {}],
          ["attack/stop", {}],
          ["conquest", { extraSoldiers: 0 }],
          ["skip", {}],
        ];
        for (const [route, extra] of moves) {
          const body = { revision: this.revision, ...extra };
          const stranger = await this.api("POST", `/api/games/${id}/${route}`, { token: this.other!.token, body });
          expect(stranger.status === 403, `${route} by another account: expected 403, got ${stranger.status}`);
          const visitor = await this.api("POST", `/api/games/${id}/${route}`, { body });
          expect(visitor.status === 401, `${route} by a visitor: expected 401, got ${visitor.status}`);
        }
        expect((await this.api("POST", `/api/games/${id}/advance`, { token: this.other!.token })).status === 403, "advance by another account should be 403");
        expect((await this.api("POST", `/api/games/${id}/advance`)).status === 401, "advance by a visitor should be 401");
        const after = await this.api("GET", `/api/games/${id}`);
        expect(after.body.game.revision === this.revision || this.revision === 0, "the refused requests changed the game");
      });

      await this.step(STEPS[5], async () => {
        expect(this.gameId && this.owner, "nothing to play");
        const id = this.gameId!;
        let view = (await this.api("GET", `/api/games/${id}`)).body.game;
        for (let i = 0; i < 10 && !view.isHumanTurn; i++) view = (await this.api("POST", `/api/games/${id}/advance`, { token: this.owner!.token })).body.game; // an NPC went first
        expect(view.isHumanTurn, "it should be the owner's turn");
        const body = { revision: view.revision };
        const skipped = await this.api("POST", `/api/games/${id}/skip`, { token: this.owner!.token, body });
        expect(skipped.status === 200, `ending the turn: expected 200, got ${skipped.status} ${skipped.text.slice(0, 200)}`);
        const decisions = skipped.body.events.filter((e: { type: string }) => e.type === "npc_decision");
        expect(decisions.length >= 1 || skipped.body.moreNpcTurns, "the NPCs should have played (or reported more to play)");
        for (const d of decisions) expect(typeof d.reason === "string" && d.reason.length > 0, "every NPC decision should carry a reason");
        let last = skipped.body;
        for (let i = 0; i < 10 && last.moreNpcTurns; i++) last = (await this.api("POST", `/api/games/${id}/advance`, { token: this.owner!.token })).body;
        expect(last.game.isHumanTurn, "after the NPCs it should be the owner's turn again");
        this.revision = last.revision;
        const repeat = await this.api("POST", `/api/games/${id}/skip`, { token: this.owner!.token, body });
        expect(repeat.status === 409 && repeat.body?.error === "stale_revision", `the same request again: expected 409 stale_revision, got ${repeat.status}`);
        expect((await this.api("GET", `/api/games/${id}`)).body.game.revision === this.revision, "the stale request changed the game");
        const log = await this.api("GET", `/api/games/${id}/events?after=0&limit=500`);
        expect(log.body.events.every((e: { seq: number }, i: number) => e.seq === i + 1), "the event numbers have a gap");
        this.noPrivateData(log.body, "the event log");
      });

      await this.step(STEPS[6], async () => {
        const id = this.gameId!;
        const again = await this.api("POST", `/api/games/${id}/advance`, { token: this.owner!.token });
        expect(again.status === 200 && again.body.events.length === 0 && again.body.revision === this.revision, "advance on the owner's turn should do nothing");
        const list = await this.api("GET", "/api/games?status=in_progress", { token: this.owner!.token });
        expect(list.status === 200 && list.body.games.some((g: { id: string }) => g.id === id), "the game should be in the owner's list");
        expect(list.body.games.length === 1, "the owner should have exactly the one throwaway game");
        const others = await this.api("GET", "/api/games", { token: this.other!.token });
        expect(others.status === 200 && others.body.games.length === 0, "the other account should see no games");
      });

      await this.step(STEPS[7], async () => {
        expect(this.gameId && this.owner, "nothing to play");
        const id = this.gameId!;
        const token = this.owner!.token;
        let view = (await this.api("GET", `/api/games/${id}`)).body.game;
        expect(view.isHumanTurn, "it should be the owner's turn");
        const mine = view.countries.filter((c: { ownerId: string }) => c.ownerId === view.humanPlayerId);
        expect(mine.length >= 1, "the owner should own a country");
        let revision: number = view.revision;
        if (view.pendingReinforcements > 0) {
          const placed = await this.api("POST", `/api/games/${id}/reinforce`, { token, body: { revision, placements: [{ code: mine[0].code, count: view.pendingReinforcements }] } });
          expect(placed.status === 200, `placing reinforcements: expected 200, got ${placed.status} ${placed.text.slice(0, 200)}`);
          revision = placed.body.revision;
          view = placed.body.game;
        }
        const attacker = view.countries.filter((c: { ownerId: string; soldiers: number }) => c.ownerId === view.humanPlayerId && c.soldiers >= 2).sort((a: { soldiers: number }, b: { soldiers: number }) => b.soldiers - a.soldiers)[0];
        const target = view.countries.find((c: { ownerId: string }) => c.ownerId !== view.humanPlayerId);
        expect(attacker && target, "no attack is possible: the owner needs a country with 2 or more soldiers");
        const started = await this.api("POST", `/api/games/${id}/attack/start`, { token, body: { revision, from: attacker.code, to: target.code } });
        expect(started.status === 200, `starting the attack: expected 200, got ${started.status} ${started.text.slice(0, 200)}`);
        const rolled = await this.api("POST", `/api/games/${id}/attack/roll`, { token, body: { revision: started.body.revision } });
        expect(rolled.status === 200, `rolling: expected 200, got ${rolled.status} ${rolled.text.slice(0, 200)}`);
        const battle = rolled.body.events.find((e: { type: string }) => e.type === "battle_round");
        expect(battle, "the roll should have recorded a battle round");
        expect(battle.commentary === undefined, "the answer to the roll should not wait for the commentary");
        // The commentary is written after the answer has been sent: poll the public events for it.
        const started20 = Date.now();
        let line: { commentary?: string; commentarySource?: string } | undefined;
        for (;;) {
          const log = await this.api("GET", `/api/games/${id}/events?after=${battle.seq - 1}&limit=1`);
          const found = log.body?.events?.[0];
          if (found?.seq === battle.seq && typeof found.commentary === "string") {
            line = found;
            break;
          }
          if (Date.now() - started20 > COMMENTARY_WAIT_MS) break;
          await this.sleep(1000);
        }
        expect(line, `no commentary appeared on the battle round within ${COMMENTARY_WAIT_MS / 1000} seconds`);
        expect(line!.commentary!.trim().length > 0 && line!.commentary!.length <= 600, "the commentary should be a short, non-empty line");
        expect(line!.commentarySource === "ai" || line!.commentarySource === "template", `commentarySource should be "ai" or "template", was ${JSON.stringify(line!.commentarySource)}`);
        expect(!/[<>]/.test(line!.commentary!), "the commentary should be plain text");
        this.noPrivateData(line, "the commentary");
        this.log(`        commentary came from: ${line!.commentarySource} (after about ${Math.round((Date.now() - started20) / 1000)} s)`);
        // End the turn the way a player would, whatever the dice did, then let the NPCs play.
        let state = (await this.api("GET", `/api/games/${id}`)).body.game;
        const settle = async (route: string, extra: object) => {
          const answer = await this.api("POST", `/api/games/${id}/${route}`, { token, body: { revision: state.revision, ...extra } });
          expect(answer.status === 200, `${route}: expected 200, got ${answer.status} ${answer.text.slice(0, 200)}`);
          state = answer.body.game;
          return answer.body;
        };
        let last: { moreNpcTurns?: boolean } = {};
        if (state.conquestPending) await settle("conquest", { extraSoldiers: 0 });
        if (state.activeAttack) last = await settle("attack/stop", {});
        else if (state.isHumanTurn) last = await settle("skip", {});
        for (let i = 0; i < 10 && last.moreNpcTurns; i++) last = (await this.api("POST", `/api/games/${id}/advance`, { token })).body;
        const now = (await this.api("GET", `/api/games/${id}`)).body.game;
        this.revision = now.revision;
      });

      await this.step(STEPS[8], async () => {
        const unknownField = await this.api("POST", "/api/games", { token: this.owner!.token, body: { countryCode: "ZA", ownerUid: "x" } });
        expect(unknownField.status === 400, `an unknown field: expected 400, got ${unknownField.status}`);
        const huge = await this.api("POST", "/api/games", { token: this.owner!.token, raw: JSON.stringify({ countryCode: "ZA", pad: "x".repeat(20_000) }) });
        expect(huge.status === 413, `a too-large body: expected 413, got ${huge.status}`);
        const badJson = await this.api("POST", "/api/games", { token: this.owner!.token, raw: "{nope" });
        expect(badJson.status === 400, `bad JSON: expected 400, got ${badJson.status}`);
      });

      await this.step(STEPS[9], async () => {
        const [h, p, s] = this.owner!.token.split(".");
        const claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as Record<string, unknown>;
        const forged = [h, Buffer.from(JSON.stringify({ ...claims, user_id: "someone-else", sub: "someone-else" })).toString("base64url"), s].join(".");
        const flipped = [h, p, `${s.slice(0, -4)}${s.slice(-4) === "AAAA" ? "BBBB" : "AAAA"}`].join(".");
        for (const token of [forged, flipped]) {
          const refused = await this.api("POST", "/api/games", { token, body: { countryCode: "ZA" } });
          expect(refused.status === 401, `a tampered token: expected 401, got ${refused.status}`);
        }
      });

      await this.step(STEPS[10], async () => {
        await this.target.admin.auth.deleteUser(this.other!.uid);
        const refused = await this.api("GET", "/api/games", { token: this.other!.token });
        expect(refused.status === 401, `a deleted user's token: expected 401, got ${refused.status}`);
      });

      await this.step(STEPS[11], async () => {
        await this.sleep(1200); // revocation is measured in whole seconds
        await this.target.admin.auth.revokeRefreshTokens(this.owner!.uid);
        const refused = await this.api("GET", "/api/games", { token: this.owner!.token });
        expect(refused.status === 401, `a revoked token: expected 401, got ${refused.status}`);
      });
    } finally {
      cleaned = await this.cleanUp();
    }
    const ok = this.failures.length === 0 && cleaned;
    this.log(`\n${ok ? "ALL STEPS PASSED" : `${this.failures.length} STEP(S) FAILED${cleaned ? "" : ", and the clean-up was incomplete"}`}`);
    return ok ? 0 : 1;
  }

  // ------------------------------------------------------------------------------------------ clean-up

  /** Throwaway accounts (by their exact email pattern and name) and the games they own. Nothing else is ever listed. */
  private async findLeftovers(): Promise<{ users: { uid: string; name: string }[]; games: string[] }> {
    const users: { uid: string; name: string }[] = [];
    let pageToken: string | undefined;
    do {
      const page = await this.target.admin.auth.listUsers(1000, pageToken);
      for (const user of page.users) {
        if (user.email && SMOKE_EMAIL.test(user.email) && [SMOKE_NAME, SMOKE_OTHER_NAME].includes(user.displayName ?? "")) users.push({ uid: user.uid, name: user.displayName! });
      }
      pageToken = page.pageToken;
    } while (pageToken);
    const games: string[] = [];
    for (const user of users) {
      const found = await this.target.admin.db.collection("games").where("ownerUid", "==", user.uid).get();
      for (const doc of found.docs) if (doc.get("ownerName") === user.name) games.push(doc.id);
    }
    return { users, games };
  }

  /** Deletes the games, then the accounts, then checks. Only things matching the guards above are touched. */
  private async cleanUp(): Promise<boolean> {
    try {
      const { users, games } = await this.findLeftovers();
      this.log(`\nClean-up: ${users.length} throwaway account(s), ${games.length} game(s)`);
      const { db, auth } = this.target.admin;
      for (const id of games) {
        if (!GAME_ID.test(id)) continue;
        const ref = db.collection("games").doc(id);
        for (const event of await ref.collection("events").listDocuments()) await event.delete();
        await ref.delete();
      }
      for (const user of users) await auth.deleteUser(user.uid);
      const left = await this.findLeftovers();
      if (this.gameId && this.base) {
        const gone = await this.api("GET", `/api/games/${this.gameId}`);
        if (gone.status !== 404) {
          this.log(`  FAIL  the deleted game still answers (${gone.status})`);
          return false;
        }
      }
      const clean = left.users.length === 0 && left.games.length === 0;
      this.log(clean ? "  PASS  nothing is left" : `  FAIL  ${left.users.length} account(s) and ${left.games.length} game(s) are still there`);
      return clean;
    } catch (error) {
      this.log(`  FAIL  the clean-up could not finish: ${error instanceof Error ? error.message : String(error)}\n        Run: npm run smoke:api -- --cleanup-only`);
      return false;
    }
  }

  async cleanupOnly(): Promise<number> {
    const ok = await this.cleanUp();
    this.log(ok ? "\nCLEAN-UP COMPLETE" : "\nCLEAN-UP INCOMPLETE");
    return ok ? 0 : 1;
  }
}
