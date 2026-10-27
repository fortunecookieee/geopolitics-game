// @vitest-environment jsdom
import "./helpers/dom";
import { existsSync, readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageFade } from "@/components/landing/PageFade";
import { contrast } from "./helpers/contrast";

const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
const token = (n: string) => new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`, "i").exec(root)![1].toLowerCase();

describe("the page background", () => {
  it("the old hero background layer and the static dither bands no longer exist", () => {
    expect(existsSync("src/components/DitherBackdrop.tsx")).toBe(false);
    expect(existsSync("src/components/landing/PageDither.tsx")).toBe(false);
    expect(css).not.toMatch(/dither-band|dither-dense|dither-medium|dither-sparse|--dither-strength/);
    const hero = readFileSync("src/components/landing/LandingHero.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(hero).not.toMatch(/DitherBackdrop|<Dither\b|BackgroundDither/);
    expect(hero).toContain("scanlines");
    expect(hero).toContain('data-testid="hero-vignette"');
  });

  it("one background canvas for the whole landing page, with the fade overlay inside <main>", () => {
    const page = readFileSync("src/app/page.tsx", "utf8");
    expect((page.match(/<BackgroundDither \/>/g) ?? []).length).toBe(1);
    expect(page).toMatch(/<main className="relative[^"]*">\s*<PageFade \/>/);
  });

  it("the fade is a pure CSS gradient on a page-length overlay that scrolls with the content (not fixed, no listeners)", () => {
    render(<PageFade />);
    const fade = screen.getByTestId("page-fade");
    expect(fade).toHaveAttribute("aria-hidden", "true");
    for (const c of ["pointer-events-none", "absolute", "h-full"]) expect(fade.className.split(" ")).toContain(c);
    expect(fade.className).not.toMatch(/\bfixed\b/);
    const bg = fade.style.background;
    expect(bg).toMatch(/linear-gradient\(to bottom, transparent 0(px)?, transparent 70vh/);
    expect(bg).toMatch(/var\(--bg\) 90%, transparent\) 200vh/); // nearly solid about two screens down
    expect(bg).not.toMatch(/var\(--bg\) 100%/); // a faint hint stays near the footer
    expect(readFileSync("src/components/landing/PageFade.tsx", "utf8")).not.toMatch(/use client|addEventListener|onScroll/);
  });

  it("--bg-strength keeps every text colour on the background at 4.5:1 over the brightest wave pixel", () => {
    const strength = Number(/--bg-strength:\s*([\d.]+)/.exec(root)![1]);
    expect(strength).toBe(0.35);
    const mix = (fg: string, bg: string, a: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(bg.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("");
    const brightest = mix(token("dither-wave"), token("bg"), strength);
    for (const t of ["text", "muted", "grey", "phosphor"]) expect(contrast(token(t), brightest), t).toBeGreaterThanOrEqual(4.5);
  });

  it("no blend modes or backdrop filters on the background pieces", () => {
    for (const f of ["src/components/BackgroundDither.tsx", "src/components/landing/PageFade.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/mix-blend|backdrop-filter|backdrop-blur/);
    }
  });
});
