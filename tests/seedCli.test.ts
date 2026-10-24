import { describe, expect, it } from "vitest";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { SeedUsageError, parseSeedArgs } from "../scripts/lib/seedCli.mts";
import { runSeed, type SeedIo } from "../scripts/lib/seedCountries.mts";

describe("seed flags", () => {
  it("do a PREVIEW when no flag is given (the safe default)", () => {
    expect(parseSeedArgs([])).toEqual({ mode: "preview", prune: false, help: false });
  });

  it("understand --compare, --write, --write --prune and --help", () => {
    expect(parseSeedArgs(["--compare"])).toMatchObject({ mode: "compare", prune: false });
    expect(parseSeedArgs(["--write"])).toMatchObject({ mode: "write", prune: false });
    expect(parseSeedArgs(["--write", "--prune"])).toMatchObject({ mode: "write", prune: true });
    expect(parseSeedArgs(["--prune", "--write"])).toMatchObject({ mode: "write", prune: true });
    expect(parseSeedArgs(["--help"]).help).toBe(true);
  });

  it("refuse unknown flags, stray words, both modes at once, and --prune without --write", () => {
    expect(() => parseSeedArgs(["--wite"])).toThrow(/Unknown flag "--wite"/);
    expect(() => parseSeedArgs(["write"])).toThrow(/Unexpected argument "write"/);
    expect(() => parseSeedArgs(["--compare", "--write"])).toThrow(/not both/);
    expect(() => parseSeedArgs(["--prune"])).toThrow(/only works together with --write/);
    expect(() => parseSeedArgs(["--compare", "--prune"])).toThrow(SeedUsageError);
    // there is deliberately no --yes: confirmation cannot be skipped
    expect(() => parseSeedArgs(["--write", "--yes"])).toThrow(/Unknown flag/);
  });
});

function fakeIo(): SeedIo & { lines: string[]; asked: string[] } {
  const lines: string[] = [];
  const asked: string[] = [];
  return {
    lines,
    asked,
    interactive: true,
    log: (line = "") => void lines.push(line),
    ask: async (question) => {
      asked.push(question);
      return "";
    },
  };
}

const neverConnect = async () => {
  throw new Error("the script tried to connect, but this must not connect");
};

describe("seed script flow (no database needed)", () => {
  it("preview connects to nothing, asks nothing, and says nothing was written", async () => {
    const io = fakeIo();
    const code = await runSeed({ argv: [], env: {}, io, connect: neverConnect });
    const text = io.lines.join("\n");
    expect(code).toBe(0);
    expect(text).toMatch(/PREVIEW \(connects to nothing, reads nothing, writes nothing\)/);
    expect(text).toMatch(/Would write 234 documents/);
    expect(text).toMatch(/Batches: 5 of at most 50 \(sizes 50, 50, 50, 50, 34\)/);
    expect(text).toMatch(/Nothing was written\./);
    expect(text).toMatch(/South Africa/);
    expect(io.asked).toEqual([]);
  });

  it("builds its records with the same function the fake repository uses", async () => {
    const io = fakeIo();
    await runSeed({ argv: [], env: {}, io, connect: neverConnect, records: loadCountryRecords().slice(0, 3) });
    expect(io.lines.join("\n")).toMatch(/Records built: 3/);
  });

  it("a wrong flag prints the usage and returns 2 without connecting", async () => {
    for (const argv of [["--bogus"], ["--prune"], ["--compare", "--write"]]) {
      const io = fakeIo();
      expect(await runSeed({ argv, env: {}, io, connect: neverConnect })).toBe(2);
      expect(io.lines.join("\n")).toMatch(/Usage: npm run seed:countries/);
    }
  });

  it("--help prints the usage and returns 0", async () => {
    const io = fakeIo();
    expect(await runSeed({ argv: ["--help"], env: {}, io, connect: neverConnect })).toBe(0);
    expect(io.lines.join("\n")).toMatch(/\(no flag\)\s+PREVIEW/);
  });

  it("a failure never shows a secret from the environment", async () => {
    const SECRET = "-----BEGIN PRIVATE KEY-----\nSENTINELSECRETBODY0123456789abcdef\n-----END PRIVATE KEY-----\n";
    const io = fakeIo();
    const code = await runSeed({
      argv: ["--compare"],
      env: { FIREBASE_ADMIN_PRIVATE_KEY: SECRET, GEMINI_API_KEY: "gemini-sentinel-key-123" },
      io,
      connect: async () => {
        throw new Error(`could not connect with ${SECRET} and gemini-sentinel-key-123`);
      },
    });
    const text = io.lines.join("\n");
    expect(code).toBe(1);
    expect(text).toMatch(/Seed failed:/);
    expect(text).toContain("[hidden]");
    expect(text).not.toContain("SENTINELSECRETBODY");
    expect(text).not.toContain("gemini-sentinel-key-123");
  });
});
