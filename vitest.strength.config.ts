import { defineConfig } from "vitest/config";
import { plugins, reporters, resolve } from "./vitest.base.ts";

// The slow NPC strength simulations (hundreds of whole games). Run with `npm run test:strength`; not part of `npm test`.
export default defineConfig({
  plugins,
  resolve,
  test: {
    environment: "node",
    include: ["tests/strength/**/*.test.{ts,tsx}"],
    reporters,
    testTimeout: 1_800_000,
  },
});
