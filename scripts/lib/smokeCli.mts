// Reads the flags of `npm run smoke:live`. Safe by default: with no flag it only previews, offline.

export type SmokeMode = "preview" | "run" | "cleanup";

export interface SmokeOptions {
  mode: SmokeMode;
  help: boolean;
}

export class SmokeUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SmokeUsageError";
  }
}

export const SMOKE_USAGE = [
  "Usage: npm run smoke:live -- [flag]",
  "",
  "  (no flag)       PREVIEW. Connects to nothing and writes nothing: lists the steps it would run.",
  "  --run           Runs the smoke test. On a real project it asks you to type the project ID first.",
  "                  It creates throwaway games owned by smoke-test-do-not-use, then deletes them.",
  "  --cleanup-only  Deletes any throwaway games left behind by an interrupted run (also asks you to type the project ID).",
  "  --help          Show this message.",
].join("\n");

export function parseSmokeArgs(argv: readonly string[]): SmokeOptions {
  const flags = new Set<string>();
  for (const arg of argv) {
    if (!["--run", "--cleanup-only", "--help"].includes(arg)) {
      throw new SmokeUsageError(arg.startsWith("-") ? `Unknown flag "${arg}".` : `Unexpected argument "${arg}".`);
    }
    flags.add(arg);
  }
  if (flags.has("--run") && flags.has("--cleanup-only")) throw new SmokeUsageError("Use either --run or --cleanup-only, not both.");
  return { mode: flags.has("--run") ? "run" : flags.has("--cleanup-only") ? "cleanup" : "preview", help: flags.has("--help") };
}
