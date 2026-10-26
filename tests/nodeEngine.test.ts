import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Found on the first live deploy: the server's login check (firebase-admin -> jwks-rsa) loads an ES-module package
// (jose) with require(). That only works on Node 22.12 or newer (Vercel's default is 24.x, but this project's
// Vercel setting was older and the API answered an empty 500). package.json "engines" overrides the Vercel setting.

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { engines?: { node?: string } };
const require = createRequire(import.meta.url);

describe("the Node version the server needs", () => {
  it("package.json pins Node 24.x (or 22.x), which Vercel honours over the dashboard setting", () => {
    expect(pkg.engines?.node).toMatch(/^(22|24)\.x$/);
  });

  it("the Node running these tests can load the login check (it needs require() of an ES module)", () => {
    expect(process.features.require_module).toBe(true);
    expect(() => require("firebase-admin/auth")).not.toThrow();
    expect(() => require("jwks-rsa")).not.toThrow();
  });

  it("the Node running these tests is one the pin allows", () => {
    const major = Number(process.versions.node.split(".")[0]);
    expect([22, 24]).toContain(major);
  });
});
