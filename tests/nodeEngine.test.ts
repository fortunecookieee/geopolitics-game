import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Found on the first live deploy: every API call answered an empty 500, because the server's login check
// (firebase-admin -> jwks-rsa 4) loads an ES-module package (jose 6) with require(), and Vercel's Node 24 runtime refused
// ("ERR_REQUIRE_ESM ... not supported") although the same code works on a developer's Node 24. The fix pins jwks-rsa 3.2.2
// under firebase-admin (package.json "overrides"), whose jose 4 has a normal CommonJS build, so nothing depends on
// require() of an ES module any more. The test below runs Node with that feature switched off, like the live server.

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { engines?: { node?: string } };
const require = createRequire(import.meta.url);
// jwks-rsa is firebase-admin's own dependency (npm keeps this pinned copy next to it), so look for it from there.
const fromFirebaseAdmin = createRequire(require.resolve("firebase-admin/app"));

describe("the Node version the server needs", () => {
  it("package.json pins Node 24.x (or 22.x), which Vercel honours over the dashboard setting", () => {
    expect(pkg.engines?.node).toMatch(/^(22|24)\.x$/);
  });

  it("the Node running these tests can load the login check (it needs require() of an ES module)", () => {
    expect(process.features.require_module).toBe(true);
    expect(() => require("firebase-admin/auth")).not.toThrow();
    expect(() => fromFirebaseAdmin("jwks-rsa")).not.toThrow();
  });

  it("the Node running these tests is one the pin allows", () => {
    const major = Number(process.versions.node.split(".")[0]);
    expect([22, 24]).toContain(major);
  });

  it("firebase-admin loads with require() of ES modules switched off, as on the live server (the live failure)", () => {
    const run = spawnSync(process.execPath, ["--no-experimental-require-module", "-e", 'require("firebase-admin/app");require("firebase-admin/auth");require("firebase-admin/firestore");'], {
      cwd: new URL("..", import.meta.url).pathname,
      encoding: "utf8",
    });
    expect(run.stderr).not.toContain("ERR_REQUIRE_ESM");
    expect(run.status).toBe(0);
  });

  it("jwks-rsa under firebase-admin is the 3.x line (jose 4, which has a CommonJS build), pinned by package.json overrides", () => {
    const overrides = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { overrides?: Record<string, Record<string, string>> }).overrides;
    expect(overrides?.["firebase-admin"]?.["jwks-rsa"]).toMatch(/^3\./);
    const jwks = fromFirebaseAdmin("jwks-rsa/package.json") as { version: string };
    expect(jwks.version).toMatch(/^3\./);
  });
});
