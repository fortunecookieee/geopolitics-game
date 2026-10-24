import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A fast check of the SHAPE of firestore.rules, with no emulator: the exact list of allow statements.
// If someone loosens a rule (say `allow write: if true`), this fails at once. The behaviour itself is tested
// on the emulator in tests/emulator/rules.firestore.test.ts.

const text = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const code = text.replace(/\/\/.*$/gm, "");

/** Every `allow` statement as "path | methods | condition", read from the file. */
function allowStatements(source: string): string[] {
  const stack: string[] = [];
  const found: string[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    const match = line.match(/^match\s+(\S+)\s*\{$/);
    if (match) stack.push(match[1]);
    else if (/^(service|function)\b.*\{$/.test(line)) stack.push("");
    const allow = line.match(/^allow\s+([^:]+):\s*if\s+(.+);$/);
    if (allow) {
      const path = stack.filter((s) => s.startsWith("/")).join("").replace("/databases/{database}/documents", "");
      found.push(`${path} | ${allow[1].split(",").map((m) => m.trim()).join(", ")} | ${allow[2].trim()}`);
    }
    if (line === "}") stack.pop();
  }
  return found;
}

describe("firestore.rules: the exact list of what is allowed", () => {
  it("is the intended list, and nothing more", () => {
    expect(allowStatements(code)).toEqual([
      "/countries/{code} | get, list | true",
      "/countries/{code} | write | false",
      "/games/{gameId} | get | true",
      "/games/{gameId} | list | false",
      "/games/{gameId} | write | false",
      "/games/{gameId}/events/{seq} | get, list | true",
      "/games/{gameId}/events/{seq} | write | false",
      "/users/{uid} | get | isOwner(uid)",
      "/users/{uid} | list | false",
      "/users/{uid} | create | isOwner(uid) && validNewProfile()",
      "/users/{uid} | update | isOwner(uid) && validProfileUpdate()",
      "/users/{uid} | delete | false",
      "/{document=**} | read, write | false",
    ]);
  });

  it("opens only reads, and only on countries, one game, and a game's events: no write is ever 'if true'", () => {
    for (const statement of allowStatements(code)) {
      const [path, methods, condition] = statement.split(" | ");
      if (condition === "true") {
        expect(methods.split(", ").every((m) => ["get", "list", "read"].includes(m)), statement).toBe(true);
        expect(["/countries/{code}", "/games/{gameId}", "/games/{gameId}/events/{seq}"], statement).toContain(path);
      }
      if (/\b(write|create|update|delete)\b/.test(methods)) expect(condition, statement).not.toBe("true");
    }
  });

  it("has no rule for collection-group queries, so one query cannot sweep every game's events", () => {
    const wildcards = code.match(/match\s+\S*\{[A-Za-z]+=\*\*\}\S*\s*\{/g) ?? [];
    expect(wildcards.map((w) => w.replace(/\s+/g, " "))).toEqual(["match /{document=**} {"]);
    expect(code).not.toMatch(/\{path=\*\*\}/);
  });

  it("has exactly these helper rules: who is the owner, and what a profile may contain", () => {
    const functions = Object.fromEntries(
      [...code.matchAll(/function (\w+)\(([^)]*)\)\s*\{([\s\S]*?)\n {4}\}/g)].map((m) => [m[1], `(${m[2]}) ${m[3].replace(/\s+/g, " ").trim()}`]),
    );
    expect(functions).toEqual({
      isOwner: "(uid) return request.auth != null && request.auth.uid == uid;",
      validName: "(name) return name is string && name.size() >= 1 && name.size() <= 40;",
      validNewProfile:
        "() let data = request.resource.data; return data.keys().hasOnly(['displayName', 'createdAt']) && data.keys().hasAll(['displayName', 'createdAt']) && validName(data.displayName) && data.createdAt == request.time;",
      validProfileUpdate:
        "() let data = request.resource.data; return data.keys().hasOnly(['displayName', 'createdAt']) && data.keys().hasAll(['displayName', 'createdAt']) && validName(data.displayName) && data.createdAt == resource.data.createdAt;",
    });
  });

  it("uses rules version 2 and names the profile fields and the name limits it checks", () => {
    expect(code).toMatch(/rules_version = '2';/);
    expect(code).toMatch(/hasOnly\(\['displayName', 'createdAt'\]\)/);
    expect(code).toMatch(/name\.size\(\) >= 1 && name\.size\(\) <= 40/);
    expect(code).toMatch(/data\.createdAt == request\.time/);
    expect(code).toMatch(/data\.createdAt == resource\.data\.createdAt/);
    expect(code).toMatch(/request\.auth != null && request\.auth\.uid == uid/);
  });
});
