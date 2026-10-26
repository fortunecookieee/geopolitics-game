import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { runApiSmoke, SMOKE_NAME, type ApiSmokeTarget } from "../../scripts/lib/apiSmoke.mts";
import { connectApiSmokeTarget } from "../../scripts/lib/apiSmokeConnect.mts";
import { connectToEmulator, type EmulatorConnection } from "../../scripts/lib/emulatorConnection.mts";
import { startLocalApi, type LocalApi } from "../helpers/localApiServer";

// Task 5.10 (rehearsal): the REAL route files, the REAL wiring (compose.ts: Firestore repositories and the Admin SDK
// token check) and the REAL live smoke script, all against the local emulators. Nothing here can reach your real project:
// the emulators are local, the project is a demo- project, and the "server settings" below are made up on the spot.

let firestore: EmulatorConnection;
let api: LocalApi;

const out: string[] = [];
const io = { interactive: false, log: (line = "") => void out.push(line), ask: async () => "" };

const run = (extra: string[], deps: Partial<Parameters<typeof runApiSmoke>[0]> = {}) =>
  runApiSmoke({ argv: extra, env: process.env, io, connect: connectApiSmokeTarget, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), ...deps });

beforeAll(async () => {
  const pem = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
  vi.stubEnv("FIREBASE_ADMIN_PROJECT_ID", process.env.GCLOUD_PROJECT ?? "demo-geopolitics-test");
  vi.stubEnv("FIREBASE_ADMIN_CLIENT_EMAIL", "emulator@demo-geopolitics-test.iam.gserviceaccount.com");
  vi.stubEnv("FIREBASE_ADMIN_PRIVATE_KEY", `"${pem.trimEnd().replace(/\n/g, "\\n")}"`); // quoted, as pasted into a host
  vi.stubEnv("GEMINI_API_KEY", "made-up");
  vi.stubEnv("GEMINI_MODEL", "made-up");
  // Nothing may reach Google from a test: a call to Gemini is answered here with a made-up reply (the "ai" path is rehearsed).
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    String(input).startsWith("https://generativelanguage.googleapis.com/")
      ? Promise.resolve(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "A made-up commentator roars. The crowd goes wild." }] } }] }), { status: 200 }))
      : realFetch(input, init),
  );
  firestore = await connectToEmulator({ clear: true });
  // other test files leave accounts behind in the Auth emulator; start from none so the leftovers() counts are ours alone
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${firestore.projectId}/accounts`, { method: "DELETE" });
  const batch = firestore.db.batch();
  for (const country of loadCountryRecords()) batch.set(firestore.db.collection("countries").doc(country.code), country);
  await batch.commit();
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.close();
  await firestore?.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
beforeEach(() => void (out.length = 0));

async function leftovers() {
  const { createEmulatorAdminAuth } = await import("../../scripts/lib/authEmulator.mts");
  const admin = await createEmulatorAdminAuth();
  try {
    const users = (await admin.auth.listUsers(1000)).users.length;
    const games = (await firestore.db.collection("games").get()).size;
    return { users, games };
  } finally {
    await admin.close();
  }
}

describe("the live API smoke script, against the real routes on the emulators", () => {
  it("passes every step and leaves no account and no game behind", async () => {
    const code = await run(["--run", "--url", api.url]);
    const text = out.join("\n");
    expect(text, text).toContain("ALL STEPS PASSED");
    expect(code).toBe(0);
    expect(text.match(/^ {2}PASS /gm)?.length).toBe(13); // the 12 steps, and "nothing is left" after the clean-up
    expect(text).not.toContain("FAIL");
    expect(await leftovers()).toEqual({ users: 0, games: 0 });
    expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/); // no token is ever printed
    expect(text).not.toMatch(/Bearer [A-Za-z0-9._-]{20,}/);
  }, 120_000);

  it("a broken API is reported as FAIL (a visitor let in), and the clean-up still runs", async () => {
    const broken = await startLocalApi({
      tamper: async (request, response) =>
        request.method === "POST" && /\/skip$/.test(new URL(request.url).pathname) && !request.headers.get("authorization") ? Response.json({ ok: true }, { status: 200 }) : response,
    });
    try {
      const code = await run(["--run", "--url", broken.url]);
      const text = out.join("\n");
      expect(code).toBe(1);
      expect(text).toMatch(/FAIL {2}the second account is refused \(403\) on every move/);
      expect(text).toMatch(/expected 401, got 200/);
      expect(text).toContain("PASS  nothing is left");
      expect(await leftovers()).toEqual({ users: 0, games: 0 });
    } finally {
      await broken.close();
    }
  }, 120_000);

  it("a public answer that leaks the owner's uid is caught", async () => {
    const leaky = await startLocalApi({
      tamper: async (request, response) => {
        if (request.method !== "GET" || !/^\/api\/games\/[A-Za-z0-9]{20}$/.test(new URL(request.url).pathname)) return response;
        const body = await response.json();
        const owner = (await firestore.db.collection("games").where("ownerName", "==", SMOKE_NAME).get()).docs[0]?.get("ownerUid");
        return Response.json({ ...body, game: { ...body.game, ownerUid: owner } }, { status: response.status });
      },
    });
    try {
      const code = await run(["--run", "--url", leaky.url]);
      expect(code).toBe(1);
      expect(out.join("\n")).toMatch(/FAIL {2}a visitor can read the game and its events/);
      expect(await leftovers()).toEqual({ users: 0, games: 0 });
    } finally {
      await leaky.close();
    }
  }, 120_000);

  it("a clean-up that cannot finish is reported, a leftover blocks the next run, and --cleanup-only clears it", async () => {
    const failingDelete = async (env: Record<string, string | undefined>): Promise<ApiSmokeTarget> => {
      const target = await connectApiSmokeTarget(env);
      const auth = new Proxy(target.admin.auth, { get: (t, p) => (p === "deleteUser" ? async () => Promise.reject(new Error("could not delete")) : Reflect.get(t, p, t).bind?.(t) ?? Reflect.get(t, p)) });
      return { ...target, admin: { ...target.admin, auth } };
    };
    const first = await run(["--run", "--url", api.url], { connect: failingDelete });
    expect(first).toBe(1);
    expect(out.join("\n")).toMatch(/clean-up could not finish|CLEAN-UP|clean-up was incomplete/i);
    expect((await leftovers()).users).toBeGreaterThan(0);

    out.length = 0;
    const blocked = await run(["--run", "--url", api.url]);
    expect(blocked).toBe(1);
    expect(out.join("\n")).toContain("Stopped before creating anything");
    expect(out.join("\n")).toContain("--cleanup-only");

    out.length = 0;
    expect(await run(["--cleanup-only"])).toBe(0);
    expect(out.join("\n")).toContain("CLEAN-UP COMPLETE");
    expect(await leftovers()).toEqual({ users: 0, games: 0 });
  }, 120_000);

  it("--cleanup-only touches only the smoke accounts and their games, never anyone else's", async () => {
    const { createEmulatorAdminAuth } = await import("../../scripts/lib/authEmulator.mts");
    const admin = await createEmulatorAdminAuth();
    try {
      const real = await admin.auth.createUser({ email: "real.person@example.com", password: "whatever123", displayName: SMOKE_NAME }); // right name, wrong email
      await firestore.db.collection("games").doc("realgame0000000000000").set({ ownerUid: real.uid, ownerName: SMOKE_NAME });
      expect(await run(["--cleanup-only"])).toBe(0);
      expect((await admin.auth.getUser(real.uid)).uid).toBe(real.uid);
      expect((await firestore.db.collection("games").doc("realgame0000000000000").get()).exists).toBe(true);
      await firestore.db.collection("games").doc("realgame0000000000000").delete();
      await admin.auth.deleteUser(real.uid);
    } finally {
      await admin.close();
    }
  }, 60_000);
});
