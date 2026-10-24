// Reads the flags of `npm run seed:countries`. Safe by default: with no flag it only previews, offline.

export type SeedMode = "preview" | "compare" | "write";

export interface SeedOptions {
  mode: SeedMode;
  /** Also delete documents in `countries` that are not in the data files (only with --write). */
  prune: boolean;
  help: boolean;
}

export class SeedUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedUsageError";
  }
}

export const SEED_USAGE = [
  "Usage: npm run seed:countries -- [flag]",
  "",
  "  (no flag)         PREVIEW. Connects to nothing and writes nothing: shows what would be written.",
  "  --compare         Reads the target database and shows what a write would change. Writes nothing.",
  "  --write           Compares, shows the plan, asks you to type the project ID, then writes and verifies.",
  "  --write --prune   As --write, and then lists the extra documents in the countries collection and,",
  "                    after a second typed confirmation, deletes exactly those (only in countries).",
  "  --help            Show this message.",
].join("\n");

export function parseSeedArgs(argv: readonly string[]): SeedOptions {
  const flags = new Set<string>();
  for (const arg of argv) {
    if (!["--compare", "--write", "--prune", "--help"].includes(arg)) {
      throw new SeedUsageError(arg.startsWith("-") ? `Unknown flag "${arg}".` : `Unexpected argument "${arg}".`);
    }
    flags.add(arg);
  }
  if (flags.has("--compare") && flags.has("--write")) throw new SeedUsageError("Use either --compare or --write, not both.");
  if (flags.has("--prune") && !flags.has("--write")) throw new SeedUsageError("--prune only works together with --write.");
  return {
    mode: flags.has("--write") ? "write" : flags.has("--compare") ? "compare" : "preview",
    prune: flags.has("--prune"),
    help: flags.has("--help"),
  };
}
