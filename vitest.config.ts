import { defineConfig } from "vitest/config";
import { plugins, reporters, resolve } from "./vitest.base.ts";

// The normal test run: fast, needs nothing installed. The emulator tests are NOT included here;
// they run only with `npm run test:emulator`. The slow NPC strength simulations (tests/strength) run only with
// `npm run test:strength`.
export default defineConfig({
  plugins,
  resolve,
  test: {
    environment: "node",
    // Every test file runs in its own worker, and a full run keeps all the cores busy, so the slowest tests (a spawned script, a worst-case NPC turn, a big screen) can pass 5 s under load while passing in well under 1 s alone.
    testTimeout: 20000,
    include: ["tests/**/*.test.{ts,tsx}"],
    exclude: ["tests/emulator/**", "tests/strength/**", "node_modules/**"],
    reporters,
  },
});
