// @vitest-environment jsdom
import "./helpers/dom";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageDither } from "@/components/landing/PageDither";
import { contrast } from "./helpers/contrast";

const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
const token = (n: string) => new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`, "i").exec(root)![1].toLowerCase();
const utility = (name: string) => new RegExp(`@utility ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css)![1];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe("the static dither below the hero", () => {
  it("exists below the hero, behind the content, hidden from screen readers and ignoring the pointer", () => {
    render(<PageDither />);
    const layer = screen.getByTestId("page-dither");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer.className).toMatch(/\\bpointer-events-none\\b|pointer-events-none/);
    expect(layer.className).toMatch(/\babsolute\b/);
    expect(layer.className).not.toMatch(/\bfixed\b/);
    expect(layer.className).toContain("h-[150vh]");
    expect(layer.querySelectorAll(".dither-band")).toHaveLength(3);
    const page = readFileSync("src/app/page.tsx", "utf8");
    expect(page).toMatch(/<LandingHero \/>[\s\S]*<div className="relative isolate">\s*<PageDither \/>/);
  });

  it("is static and Safari-safe: no animation, no transition, no blend modes, no filters; no JavaScript or canvas", () => {
    const bands = ["dither-band", "dither-dense", "dither-medium", "dither-sparse"].map(utility).join("\n");
    expect(bands).not.toMatch(/animation|transition|mix-blend-mode|backdrop-filter|filter:/);
    expect(utility("dither-band")).toContain("pointer-events: none");
    expect(utility("dither-band")).toContain("image-rendering: pixelated");
    expect(utility("dither-band")).toContain("opacity: var(--dither-strength)");
    const src = readFileSync("src/components/landing/PageDither.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src).not.toMatch(/use client|useEffect|<canvas|webgl/i);
  });

  it("fades out in three steps with gradient masks (both the standard and the -webkit- prefix)", () => {
    for (const band of ["dither-dense", "dither-medium", "dither-sparse"]) {
      const u = utility(band);
      expect(u, band).toMatch(/-webkit-mask-image: linear-gradient\(to bottom/);
      expect(u, band).toMatch(/\n\s*mask-image: linear-gradient\(to bottom/);
      expect(u, band).toMatch(/background-image: url\("data:image\/svg\+xml,/);
    }
    expect(utility("dither-sparse")).toMatch(/transparent 100%\)/); // gone by the bottom of the layer
  });

  it("uses only token colours for its pixels, in 2px squares on an 8px (4x4) tile", () => {
    const uris = ["dither-dense", "dither-medium", "dither-sparse"].map((b) => decodeURIComponent(/url\("data:image\/svg\+xml,([^"]*)"\)/.exec(utility(b))![1]));
    const colours = new Set(uris.flatMap((u) => u.match(/#[0-9a-f]{6}/gi) ?? []).map((c) => c.toLowerCase()));
    expect([...colours].sort()).toEqual([token("phosphor"), token("line-strong")].sort());
    for (const u of uris) {
      expect(u).toContain("width='8' height='8'");
      expect(u).toContain("shape-rendering='crispEdges'");
      expect(u).toMatch(/h2v2h-2z/);
    }
    // denser bands light more of the pattern
    const lit = uris.map((u) => (u.match(/h2v2h-2z/g) ?? []).length);
    expect(lit[0]).toBeGreaterThan(lit[1]);
    expect(lit[1]).toBeGreaterThan(lit[2]);
  });

  it("keeps text at 4.5:1 or better over its brightest pixel at the chosen --dither-strength", () => {
    const strength = Number(/--dither-strength:\s*([\d.]+)/.exec(root)![1]);
    expect(strength).toBe(0.18);
    const mix = (fg: string, bg: string, a: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("");
    const brightest = mix(token("phosphor"), token("bg"), strength);
    for (const t of ["text", "muted", "grey", "phosphor"]) expect(contrast(token(t), brightest), t).toBeGreaterThanOrEqual(4.5);
  });

  it("the topographic contour background is gone (no rule, no file, no reference)", () => {
    expect(css).not.toMatch(/contours?\.svg|topograph|(^|\n)\s*body::before/);
    expect(existsSync("public/texture")).toBe(false);
    const refs = files("src").filter((f) => /contours?\.svg|\/texture\//.test(readFileSync(f, "utf8")));
    expect(refs).toEqual([]);
  });

  it("leaves the hero as it was: animated background, scanlines and vignette, and no hard border line at its bottom", () => {
    const hero = readFileSync("src/components/landing/LandingHero.tsx", "utf8");
    expect(hero).toContain("<DitherBackdrop />");
    expect(hero).toContain("scanlines");
    expect(hero).toContain('data-testid="hero-vignette"');
    expect(hero).not.toMatch(/aria-labelledby="hero-title" className="[^"]*border-b/);
  });
});
