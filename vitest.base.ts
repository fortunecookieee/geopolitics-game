import { fileURLToPath } from "node:url";
import tsconfigPaths from "vite-tsconfig-paths";

// Settings shared by the normal test run (vitest.config.ts) and the emulator run (vitest.emulator.config.ts).
export const plugins = [tsconfigPaths()];

export const resolve = {
  alias: {
    // The real package throws outside the Next.js server build; the guard itself is tested in firebaseConnections.test.ts.
    "server-only": fileURLToPath(new URL("./tests/helpers/server-only-stub.ts", import.meta.url)),
  },
};

/** Set CONTRACT_JSON=/some/file.json to also write the results as JSON (used to compare the fake and the emulator). */
export const reporters: ("default" | ["json", { outputFile: string }])[] = process.env.CONTRACT_JSON
  ? ["default", ["json", { outputFile: process.env.CONTRACT_JSON }]]
  : ["default"];
