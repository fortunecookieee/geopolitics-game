import { defineConfig } from "vitest/config";
import { plugins, reporters, resolve } from "./vitest.base.ts";

// The Firestore emulator run. Start it with `npm run test:emulator`, which starts the emulator, runs these
// tests and stops the emulator again. Running this config on its own, with no emulator, fails loudly.
export default defineConfig({
  plugins,
  resolve,
  test: {
    environment: "node",
    include: ["tests/emulator/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    reporters,
  },
});
