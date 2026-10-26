import { describe, expect, it, vi } from "vitest";
import { ApiSmokeUsageError, checkSiteUrl, parseApiSmokeArgs, runApiSmoke, type ApiSmokeTarget } from "../scripts/lib/apiSmoke.mts";

// The live API smoke script's safety rules, with fakes only (no network, no emulator). The full run against the real
// routes is rehearsed in tests/emulator/apiSmoke.emulator.test.ts.

const lines: string[] = [];
const io = (interactive: boolean, typed = "") => ({ interactive, log: (l = "") => void lines.push(l), ask: vi.fn(async () => typed) });

const realTarget = (): ApiSmokeTarget =>
  ({ kind: "real", label: "REAL PROJECT my-project", projectId: "my-project", apiKey: "PUBLIC-KEY-123", authBase: "https://identitytoolkit.googleapis.com/v1", admin: { auth: {}, db: {} }, close: async () => {} }) as unknown as ApiSmokeTarget;
const emulatorTarget = (): ApiSmokeTarget => ({ ...realTarget(), kind: "emulator", projectId: "demo-x" });

describe("arguments", () => {
  it("no flag is a preview; --run needs --url; run and clean-up cannot be combined", () => {
    expect(parseApiSmokeArgs([])).toMatchObject({ mode: "preview" });
    expect(parseApiSmokeArgs(["--run", "--url", "https://a.vercel.app"])).toMatchObject({ mode: "run", url: "https://a.vercel.app" });
    expect(parseApiSmokeArgs(["--run", "--url=https://a.vercel.app"])).toMatchObject({ mode: "run", url: "https://a.vercel.app" });
    expect(parseApiSmokeArgs(["--cleanup-only"])).toMatchObject({ mode: "cleanup" });
    expect(() => parseApiSmokeArgs(["--run"])).toThrow(ApiSmokeUsageError);
    expect(() => parseApiSmokeArgs(["--run", "--cleanup-only", "--url", "https://a.b"])).toThrow(/either/);
    expect(() => parseApiSmokeArgs(["--url"])).toThrow(/needs an address/);
    expect(() => parseApiSmokeArgs(["--url", "--run"])).toThrow(/needs an address/);
    expect(() => parseApiSmokeArgs(["--nope"])).toThrow(/Unknown flag/);
    expect(() => parseApiSmokeArgs(["stray"])).toThrow(/Unexpected argument/);
  });
});

describe("the site address", () => {
  it("a real project needs an https address on the internet, with nothing after the host", () => {
    expect(checkSiteUrl("https://geopolitics-game.vercel.app", { kind: "real" })).toBe("https://geopolitics-game.vercel.app");
    expect(checkSiteUrl("https://geopolitics-game.vercel.app/", { kind: "real" })).toBe("https://geopolitics-game.vercel.app");
    for (const bad of ["http://geopolitics-game.vercel.app", "https://localhost:3000", "https://127.0.0.1", "not a url", "https://a.vercel.app/api", "https://a.vercel.app/?x=1", "https://user:pw@a.vercel.app", "ftp://a.vercel.app"]) {
      expect(() => checkSiteUrl(bad, { kind: "real" }), bad).toThrow(ApiSmokeUsageError);
    }
  });

  it("the emulators may only be paired with an address on this computer", () => {
    expect(checkSiteUrl("http://127.0.0.1:3456", { kind: "emulator" })).toBe("http://127.0.0.1:3456");
    expect(() => checkSiteUrl("https://geopolitics-game.vercel.app", { kind: "emulator" })).toThrow(/on this computer/);
  });
});

describe("running", () => {
  it("a preview connects to nothing and creates nothing", async () => {
    lines.length = 0;
    const connect = vi.fn();
    const fetch = vi.fn();
    expect(await runApiSmoke({ argv: [], env: {}, io: io(true), connect, fetch })).toBe(0);
    expect(connect).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(lines.join("\n")).toContain("Nothing was done");
  });

  it("wrong usage exits 2 and does nothing", async () => {
    lines.length = 0;
    const connect = vi.fn();
    expect(await runApiSmoke({ argv: ["--run"], env: {}, io: io(true), connect })).toBe(2);
    expect(connect).not.toHaveBeenCalled();
    expect(await runApiSmoke({ argv: ["--help"], env: {}, io: io(true), connect })).toBe(0);
  });

  it("on a real project, with nobody at the keyboard, it does nothing", async () => {
    lines.length = 0;
    const fetch = vi.fn();
    expect(await runApiSmoke({ argv: ["--run", "--url", "https://a.vercel.app"], env: {}, io: io(false), connect: async () => realTarget(), fetch })).toBe(1);
    expect(fetch).not.toHaveBeenCalled();
    expect(lines.join("\n")).toContain("interactive terminal");
  });

  it("on a real project, the project ID must be typed exactly; anything else cancels before any request", async () => {
    for (const typed of ["", "my-projec", "MY-PROJECT", "yes"]) {
      lines.length = 0;
      const fetch = vi.fn();
      expect(await runApiSmoke({ argv: ["--run", "--url", "https://a.vercel.app"], env: {}, io: io(true, typed), connect: async () => realTarget(), fetch })).toBe(1);
      expect(fetch, typed).not.toHaveBeenCalled();
      expect(lines.join("\n")).toContain("Cancelled");
    }
  });

  it("a real project with a local or insecure address is refused before it asks anything", async () => {
    lines.length = 0;
    const fakeIo = io(true, "my-project");
    expect(await runApiSmoke({ argv: ["--run", "--url", "http://localhost:3000"], env: {}, io: fakeIo, connect: async () => realTarget(), fetch: vi.fn() })).toBe(2);
    expect(fakeIo.ask).not.toHaveBeenCalled();
  });

  it("never prints the public key, even when something fails", async () => {
    lines.length = 0;
    const connect = async () => {
      throw new Error("could not use key PUBLIC-KEY-123 or the secret SECRET-ABC");
    };
    expect(await runApiSmoke({ argv: ["--cleanup-only"], env: { GEMINI_API_KEY: "SECRET-ABC" }, io: io(true), connect: connect as never })).toBe(1);
    const text = lines.join("\n");
    expect(text).toContain("API smoke test failed");
    expect(text).not.toContain("SECRET-ABC");
  });

  it("the emulator target needs no typed confirmation", async () => {
    lines.length = 0;
    const io1 = io(false);
    const target = emulatorTarget();
    const admin = { auth: { listUsers: async () => ({ users: [], pageToken: undefined }) }, db: {} };
    // with no accounts to find, --cleanup-only just finishes: proves it did not stop to ask
    const code = await runApiSmoke({ argv: ["--cleanup-only"], env: {}, io: io1, connect: async () => ({ ...target, admin } as unknown as ApiSmokeTarget) });
    expect(io1.ask).not.toHaveBeenCalled();
    expect(code).toBe(0);
  });
});
