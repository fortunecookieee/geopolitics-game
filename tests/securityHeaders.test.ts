import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { SECURITY_HEADERS } from "@/lib/securityHeaders";

const header = (name: string) => SECURITY_HEADERS.filter((h) => h.key === name).map((h) => h.value);

describe("security headers (next.config.ts)", () => {
  it("are sent on every path", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/:path*");
    expect(rules[0].headers).toBe(SECURITY_HEADERS);
  });

  it("set nosniff, the referrer policy, framing refusal and a locked-down Permissions-Policy", () => {
    expect(header("X-Content-Type-Options")).toEqual(["nosniff"]);
    expect(header("Referrer-Policy")).toEqual(["strict-origin-when-cross-origin"]);
    expect(header("X-Frame-Options")).toEqual(["DENY"]);
    expect(header("Permissions-Policy")[0]).toMatch(/camera=\(\).*microphone=\(\).*geolocation=\(\)/);
  });

  it("enforce only frame-ancestors; the full Content-Security-Policy is report-only", () => {
    expect(header("Content-Security-Policy")).toEqual(["frame-ancestors 'none'"]);
    const report = header("Content-Security-Policy-Report-Only")[0];
    expect(report).toContain("default-src 'self'");
    expect(report).toContain("frame-ancestors 'none'");
    expect(report).toContain("identitytoolkit.googleapis.com");
    expect(report).toContain("object-src 'none'");
    expect(SECURITY_HEADERS.filter((h) => h.key === "Content-Security-Policy")).toHaveLength(1);
  });
});
