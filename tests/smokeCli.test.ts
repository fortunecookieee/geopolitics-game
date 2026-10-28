import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { SmokeUsageError, parseSmokeArgs } from "../scripts/lib/smokeCli.mts";
import { runSmoke } from "../scripts/lib/smokeTest.mts";
import type { ScriptIo } from "../scripts/lib/targets.mts";

describe("smoke flags", () => {
  it("PREVIEW when no flag is given (the safe default)", () => {
    expect(parseSmokeArgs([])).toEqual({ mode: "preview", help: false });
  });

  it("understand --run, --cleanup-only and --help", () => {
    expect(parseSmokeArgs(["--run"])).toMatchObject({ mode: "run" });
    expect(parseSmokeArgs(["--cleanup-only"])).toMatchObject({ mode: "cleanup" });
    expect(parseSmokeArgs(["--help"]).help).toBe(true);
  });

  it("refuse unknown flags, stray words and both modes at once; there is deliberately no --yes", () => {
    expect(() => parseSmokeArgs(["--rn"])).toThrow(/Unknown flag "--rn"/);
    expect(() => parseSmokeArgs(["run"])).toThrow(/Unexpected argument "run"/);
    expect(() => parseSmokeArgs(["--run", "--cleanup-only"])).toThrow(/not both/);
    expect(() => parseSmokeArgs(["--run", "--yes"])).toThrow(SmokeUsageError);
  });
});

function fakeIo(): ScriptIo & { lines: string[]; asked: string[] } {
  const lines: string[] = [];
  const asked: string[] = [];
  return { lines, asked, interactive: true, log: (l = "") => void lines.push(l), ask: async (q) => (asked.push(q), "") };
}

const neverConnect = async () => {
  throw new Error("the script tried to connect, but this must not connect");
};

describe("smoke test flow (no database needed)", () => {
  it("preview connects to nothing, asks nothing, lists the steps and says nothing was done", async () => {
    const io = fakeIo();
    expect(await runSmoke({ argv: [], env: {}, io, connect: neverConnect })).toBe(0);
    const text = io.lines.join("\n");
    expect(text).toMatch(/PREVIEW \(connects to nothing, reads nothing, writes nothing\)/);
    expect(text).toMatch(/1\. check that no throwaway games are left over/);
    expect(text).toMatch(/12\. delete every throwaway game and its events/);
    expect(text).toMatch(/owned by "smoke-test-do-not-use"/);
    expect(text).toMatch(/never touches users/);
    expect(text).toMatch(/Nothing was done\./);
    expect(io.asked).toEqual([]);
  });

  it("a wrong flag prints the usage and returns 2 without connecting", async () => {
    for (const argv of [["--bogus"], ["--run", "--cleanup-only"]]) {
      const io = fakeIo();
      expect(await runSmoke({ argv, env: {}, io, connect: neverConnect })).toBe(2);
      expect(io.lines.join("\n")).toMatch(/Usage: npm run smoke:live/);
    }
  });

  it("--help prints the usage and returns 0", async () => {
    const io = fakeIo();
    expect(await runSmoke({ argv: ["--help"], env: {}, io, connect: neverConnect })).toBe(0);
    expect(io.lines.join("\n")).toMatch(/\(no flag\)\s+PREVIEW/);
  });

  it("a failure to connect is reported, with no secret from the environment in it", async () => {
    const SECRET = "-----BEGIN PRIVATE KEY-----\nSENTINELSECRETBODY0123456789abcdef\n-----END PRIVATE KEY-----\n";
    const io = fakeIo();
    const code = await runSmoke({
      argv: ["--run"],
      env: { FIREBASE_ADMIN_PRIVATE_KEY: SECRET, GEMINI_API_KEY: "gemini-sentinel-key-123", NEXT_PUBLIC_FIREBASE_API_KEY: "public-sentinel-key-456" },
      io,
      connect: async () => {
        throw new Error(`could not connect with ${SECRET}, gemini-sentinel-key-123 and public-sentinel-key-456`);
      },
    });
    const text = io.lines.join("\n");
    expect(code).toBe(1);
    expect(text).toMatch(/Smoke test failed:/);
    expect(text).toContain("[hidden]");
    expect(text).not.toMatch(/SENTINEL|sentinel/);
  });
});

// The real script, run for real in a child process with a hand-made environment (never ours),
// so it cannot reach a real project whatever happens.
function smoke(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync("node_modules/.bin/tsx", ["--conditions=react-server", "scripts/smoke-live.mts", ...args], {
    cwd: process.cwd(),
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
    timeout: 60_000,
  });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

const SENTINELS = {
  FIREBASE_ADMIN_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nSENTINELKEYBODY0123456789abcdef\\n-----END PRIVATE KEY-----\\n",
  FIREBASE_ADMIN_CLIENT_EMAIL: "sentinel-client@sentinel-project.iam.gserviceaccount.com",
  GEMINI_API_KEY: "SENTINEL-GEMINI-KEY-0123456789",
  NEXT_PUBLIC_FIREBASE_API_KEY: "SENTINEL-PUBLIC-API-KEY-0123456789",
};

// These start a real child process, so they are slow when the whole suite runs in parallel: 30 seconds, not the 5 default.
describe("the smoke script, run for real", { timeout: 30_000 }, () => {
  it("previews with no flag, connecting to nothing and printing nothing from the environment", () => {
    const { code, out } = smoke([], { ...SENTINELS, FIREBASE_ADMIN_PROJECT_ID: "sentinel-project", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "sentinel-project" });
    expect(code).toBe(0);
    expect(out).toMatch(/PREVIEW/);
    expect(out).not.toMatch(/SENTINEL|sentinel/);
  });

  it("refuses a wrong flag with the usage and exit code 2", () => {
    for (const args of [["--yes"], ["--run", "--cleanup-only"]]) {
      const { code, out } = smoke(args);
      expect(code, args.join(" ")).toBe(2);
      expect(out).toMatch(/Usage: npm run smoke:live/);
    }
  });

  it("--run against the real project stops early, without connecting, when the settings are missing, mismatched, or a demo project", () => {
    expect(smoke(["--run"]).out).toMatch(/Smoke test failed: FIREBASE_ADMIN_PROJECT_ID is not set/);
    const mismatch = smoke(["--run"], { ...SENTINELS, FIREBASE_ADMIN_PROJECT_ID: "project-one", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "project-two" });
    expect(mismatch.code).toBe(1);
    expect(mismatch.out).toMatch(/The two project IDs in \.env\.local disagree/);
    expect(mismatch.out).not.toMatch(/SENTINEL/);
    expect(smoke(["--cleanup-only"], { FIREBASE_ADMIN_PROJECT_ID: "demo-x", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-x" }).out).toMatch(/is a demo project/);
    expect(smoke(["--run"], { FIREBASE_ADMIN_PROJECT_ID: "other-project", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "other-project" }).out).toMatch(/\.firebaserc says/);
  });
});
