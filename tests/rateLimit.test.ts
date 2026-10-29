import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listGames, POST as createGame } from "@/app/api/games/route";
import { GET as getGame } from "@/app/api/games/[id]/route";
import { GET as getEvents } from "@/app/api/games/[id]/events/route";
import { POST as skip } from "@/app/api/games/[id]/skip/route";
import { GET as listCountries } from "@/app/api/countries/route";
import { InMemoryRateLimitRepository } from "@/data/memory";
import { applyHit } from "@/domain/ports";
import { RateLimiter } from "@/services/RateLimiter";
import { RATE_CREATE, RATE_MOVE, RATE_READ_IP, RATE_READ_USER } from "@/services/limits";
import { PEOPLE, api, buildApi, setApi } from "./helpers/apiHarness";

vi.mock("@/app/api/_lib/compose", async () => (await import("./helpers/apiHarness")).composeMock);

let clock = 1_000_000;
let store: InMemoryRateLimitRepository;
const warnings: string[] = [];

beforeEach(() => {
  clock = 1_000_000;
  store = new InMemoryRateLimitRepository();
  warnings.length = 0;
  setApi(buildApi({ seed: 1 }));
  api.limiter = new RateLimiter(store, () => clock, (m) => warnings.push(m));
});

const asOwner = { authorization: `Bearer ${PEOPLE.owner.token}` };
const post = (path: string, headers: Record<string, string> = asOwner, body: unknown = { countryCode: "ZA" }) =>
  new Request(`http://localhost${path}`, { method: "POST", headers, body: JSON.stringify(body) });
const get = (path: string, headers: Record<string, string> = {}) => new Request(`http://localhost${path}`, { headers });
const ctx = { params: Promise.resolve({ id: "missing" }) };

describe("the window rule (applyHit)", () => {
  it("counts up to the limit, refuses after it without counting, and opens a new window when the time is up", () => {
    let w = applyHit(null, 0, 2, 1000);
    expect(w.decision.allowed).toBe(true);
    w = applyHit(w.next, 10, 2, 1000);
    expect(w.next).toEqual({ start: 0, count: 2 });
    const refused = applyHit(w.next, 400, 2, 1000);
    expect(refused.decision).toEqual({ allowed: false, retryAfterMs: 600 });
    expect(refused.next).toBeNull(); // a refused request writes nothing
    expect(applyHit(w.next, 1000, 2, 1000).next).toEqual({ start: 1000, count: 1 });
  });
});

describe("limits are far above normal play", () => {
  it("allows at least 2 moves a second, 100 reads a minute per person and a classroom's worth per address", () => {
    expect(RATE_MOVE.limit / (RATE_MOVE.windowMs / 1000)).toBeGreaterThanOrEqual(2);
    expect(RATE_READ_USER.limit).toBeGreaterThanOrEqual(100);
    expect(RATE_READ_IP.limit).toBeGreaterThanOrEqual(300);
    expect(RATE_CREATE).toMatchObject({ limit: 10, windowMs: 3_600_000 });
  });
});

describe("game creation", () => {
  it("refuses the 11th start in an hour with 429, a plain message and Retry-After, and allows it again later", async () => {
    // Games finish at once here so the separate 10-games-in-progress rule is not what answers.
    for (let i = 0; i < RATE_CREATE.limit; i++) {
      const r = await createGame(post("/api/games"));
      expect(r.status, `start ${i + 1}`).not.toBe(429);
    }
    const refused = await createGame(post("/api/games"));
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBe("3600");
    const body = await refused.json();
    expect(body.error).toBe("rate_limited");
    expect(body.message).toMatch(/too fast/i);
    clock += RATE_CREATE.windowMs;
    expect((await createGame(post("/api/games"))).status).not.toBe(429);
  });

  it("counts each person on their own", async () => {
    for (let i = 0; i < RATE_CREATE.limit; i++) await createGame(post("/api/games"));
    expect((await createGame(post("/api/games"))).status).toBe(429);
    expect((await createGame(post("/api/games", { authorization: `Bearer ${PEOPLE.other.token}` }))).status).not.toBe(429);
  });
});

describe("moves", () => {
  it("refuses the 121st move in a minute (even one that would be refused for another reason), and counts from the person, not the game", async () => {
    for (let i = 0; i < RATE_MOVE.limit; i++) expect((await skip(post("/api/games/g/skip", asOwner, {}), ctx)).status).not.toBe(429);
    const refused = await skip(post("/api/games/g/skip", asOwner, {}), ctx);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await skip(post("/api/games/g/skip", { authorization: `Bearer ${PEOPLE.other.token}` }, {}), ctx)).status).not.toBe(429);
    clock += RATE_MOVE.windowMs;
    expect((await skip(post("/api/games/g/skip", asOwner, {}), ctx)).status).not.toBe(429);
  });

  it("does not count a request that failed to sign in", async () => {
    for (let i = 0; i < RATE_MOVE.limit + 5; i++) expect((await skip(post("/api/games/g/skip", {}, {}), ctx)).status).toBe(401);
    expect(store.windows.size).toBe(0);
  });
});

describe("reading", () => {
  it("limits the signed-in list per person", async () => {
    for (let i = 0; i < RATE_READ_USER.limit; i++) expect((await listGames(get("/api/games", asOwner))).status).toBe(200);
    expect((await listGames(get("/api/games", asOwner))).status).toBe(429);
  });

  it("limits the public reads per address, using the first x-forwarded-for entry, and other addresses are unaffected", async () => {
    const from = (ip: string) => get("/api/countries", { "x-forwarded-for": `${ip}, 10.0.0.1` });
    for (let i = 0; i < RATE_READ_IP.limit; i++) await listCountries(from("203.0.113.7"));
    const refused = await listCountries(from("203.0.113.7"));
    expect(refused.status).toBe(429);
    expect(refused.headers.get("Retry-After")).toBeTruthy();
    expect((await listCountries(from("203.0.113.8"))).status).toBe(200);
    // the game and its events share the same per-address counter family
    expect((await getGame(get("/api/games/x", { "x-forwarded-for": "203.0.113.7" }), ctx)).status).toBe(429);
    expect((await getEvents(get("/api/games/x/events", { "x-forwarded-for": "203.0.113.7" }), ctx)).status).toBe(429);
  });

  it("keeps no address or user id in a counter's key in plain text", async () => {
    await listCountries(get("/api/countries", { "x-forwarded-for": "203.0.113.7" }));
    await listGames(get("/api/games", asOwner));
    for (const key of store.windows.keys()) {
      expect(key).not.toContain("203");
      expect(key).not.toContain("owner-uid");
    }
  });
});

describe("failing open", () => {
  it("lets the request through, and says so in a warning, when the counter store errors", async () => {
    api.limiter = new RateLimiter({ hit: async () => { throw new Error("firestore down"); } }, () => clock, (m) => warnings.push(m));
    expect((await listCountries(get("/api/countries"))).status).toBe(200);
    expect((await listGames(get("/api/games", asOwner))).status).toBe(200);
    expect(warnings.length).toBe(2);
    expect(warnings[0]).not.toContain("firestore down"); // only the error's name is logged
  });

  it("lets the request through when the limiter cannot even be built", async () => {
    api.limiter = undefined as never; // getLimiter() then hands back undefined, and using it throws
    expect((await listCountries(get("/api/countries"))).status).toBe(200);
  });
});
