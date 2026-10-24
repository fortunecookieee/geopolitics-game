import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// The real script, run for real in a child process with tsx and the same flags as `npm run seed:countries`.
// The child gets a hand-made environment (never ours), so it cannot reach a real project whatever happens.

function seed(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync("node_modules/.bin/tsx", ["--conditions=react-server", "scripts/seed-countries.mts", ...args], {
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

describe("the seed script, run for real", () => {
  it("previews with no flag: connects to nothing, and prints nothing from the environment", () => {
    const { code, out } = seed([], { ...SENTINELS, FIREBASE_ADMIN_PROJECT_ID: "sentinel-project", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "sentinel-project" });
    expect(code).toBe(0);
    expect(out).toMatch(/PREVIEW \(connects to nothing, reads nothing, writes nothing\)/);
    expect(out).toMatch(/Would write 234 documents/);
    expect(out).not.toMatch(/SENTINEL|sentinel/);
  });

  it("refuses a wrong flag with the usage and exit code 2", () => {
    for (const args of [["--prune"], ["--yes"], ["--write", "--compare"]]) {
      const { code, out } = seed(args);
      expect(code, args.join(" ")).toBe(2);
      expect(out).toMatch(/Usage: npm run seed:countries/);
    }
  });

  it("--compare against the real project stops early, without connecting, when the settings are missing", () => {
    const { code, out } = seed(["--compare"]);
    expect(code).toBe(1);
    expect(out).toMatch(/Seed failed: FIREBASE_ADMIN_PROJECT_ID is not set/);
  });

  it("--write stops without connecting when the two project IDs disagree, and shows no secret", () => {
    const { code, out } = seed(["--write"], { ...SENTINELS, FIREBASE_ADMIN_PROJECT_ID: "project-one", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "project-two" });
    expect(code).toBe(1);
    expect(out).toMatch(/Seed failed: The two project IDs in \.env\.local disagree/);
    expect(out).not.toMatch(/SENTINEL/);
  });

  it("refuses a demo project id as a 'real' target", () => {
    const { code, out } = seed(["--compare"], { FIREBASE_ADMIN_PROJECT_ID: "demo-something", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-something" });
    expect(code).toBe(1);
    expect(out).toMatch(/is a demo project/);
  });

  it("stops when .env.local and .firebaserc name different projects", () => {
    const { code, out } = seed(["--compare"], { FIREBASE_ADMIN_PROJECT_ID: "some-other-project", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "some-other-project" });
    expect(code).toBe(1);
    expect(out).toMatch(/\.env\.local says "some-other-project" but \.firebaserc says/);
  });
});
