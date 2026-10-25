import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safeRedirect";

describe("safeNextPath", () => {
  it("accepts paths on this site, with their query and hash", () => {
    expect(safeNextPath("/games/abc123")).toBe("/games/abc123");
    expect(safeNextPath("/games?status=won&x=1#top")).toBe("/games?status=won&x=1#top");
    expect(safeNextPath("  /games/abc  ")).toBe("/games/abc");
    expect(safeNextPath("/")).toBe("/");
  });

  it("uses the fallback when there is nothing, or it is not a path", () => {
    for (const raw of [undefined, null, "", "   ", "games/abc", "abc"]) expect(safeNextPath(raw as string | null | undefined), String(raw)).toBe("/");
    expect(safeNextPath(undefined, "/games")).toBe("/games");
  });

  it("refuses every way of leading to another site", () => {
    for (const hostile of [
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "\\\\evil.com",
      "https://evil.com",
      "http://evil.com/path",
      "javascript:alert(1)",
      "data:text/html,hi",
      "/%2F%2Fevil.com",
      "/%5Cevil.com",
      "//evil.com/%2e%2e",
      "//evil.com/steal", // must not quietly become "/steal"
      "/\\evil.com/steal",
      "///evil.com/a/b?x=1#y",
      "/\t/evil.com",
      "/\n/evil.com",
      "x".repeat(3000),
    ]) {
      expect(safeNextPath(hostile), JSON.stringify(hostile.slice(0, 40))).toBe("/");
    }
  });

  it("will not send someone back to the log-in or sign-up page (that would loop)", () => {
    for (const loop of ["/login", "/signup", "/login?next=/x", "/signup/", "/login/extra"]) expect(safeNextPath(loop), loop).toBe("/");
    expect(safeNextPath("/loginfo")).toBe("/loginfo"); // only the real pages are blocked
  });
});
