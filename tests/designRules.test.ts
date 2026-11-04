import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}
const files = sourceFiles("src").filter((f) => !/(^|[\\/])(Dither|Radar|ReflectiveCard)\.tsx$|[\\/]vendor[\\/]/.test(f));

describe("design rules (DESIGN.md)", () => {
  it("no component uses a rounded class: shape comes from the corner cuts", () => {
    const offenders = files.filter((f) => f.endsWith(".tsx")).filter((f) => /\brounded(-[a-z0-9\[\]./]+)?\b/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("no hard-coded hex colours in components (tokens only); the canvas colours (backdrop, radar, card tint) and the logo globe greens (GlobeMark) are the exceptions", () => {
    const offenders = files
      .filter((f) => f.endsWith(".tsx") && !f.endsWith("BackgroundDither.tsx") && !f.endsWith("RadarScope.tsx") && !f.endsWith("CampaignCard.tsx") && !f.endsWith("GlobeMark.tsx"))
      .filter((f) => /#[0-9a-fA-F]{6}\b/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("the heavy Dither background is imported only by BackgroundDither", () => {
    const importers = files.filter((f) => /from ["']@\/components\/Dither["']/.test(readFileSync(f, "utf8")));
    expect(importers).toEqual([join("src", "components", "BackgroundDither.tsx")]);
  });
});

describe("flags (public/flags)", () => {
  const countries = JSON.parse(readFileSync("data/country-reference.json", "utf8")) as { code: string }[] | { countries: { code: string }[] };
  const list = Array.isArray(countries) ? countries : countries.countries;

  it("has an SVG for every country, named by lower-case code", () => {
    const missing = list.filter((c) => !existsSync(join("public/flags", `${c.code.toLowerCase()}.svg`))).map((c) => c.code);
    expect(missing).toEqual([]);
    expect(readFileSync("public/flags/za.svg", "utf8")).toContain("<svg");
  });

  it("ships the MIT licence file and the README credits the version", () => {
    expect(readFileSync("public/flags/LICENSE", "utf8")).toContain("MIT License");
    expect(readFileSync("README.md", "utf8")).toContain("flag-icons");
    expect(readFileSync("README.md", "utf8")).toContain("7.6.0");
  });
});
