import { defineConfig } from "vitest/config";
import { plugins, reporters, resolve } from "./vitest.base.ts";

// The normal test run: fast, needs nothing installed. The emulator tests are NOT included here;
// they run only with `npm run test:emulator`.
export default defineConfig({
  plugins,
  resolve,
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    exclude: ["tests/emulator/**", "node_modules/**"],
    reporters,
  },
});
