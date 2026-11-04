// @vitest-environment jsdom
import "./helpers/dom";
import { existsSync, readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageFade } from "@/components/landing/PageFade";

const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];

describe("the page background", () => {
  it("the old hero background layer and the static dither bands no longer exist", () => {
    expect(existsSync("src/components/DitherBackdrop.tsx")).toBe(false);
    expect(existsSync("src/components/landing/PageDither.tsx")).toBe(false);
    expect(css).not.toMatch(/dither-band|dither-dense|dither-medium|dither-sparse|--dither-strength/);
    const hero = readFileSync("src/components/landing/LandingHero.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(hero).not.toMatch(/DitherBackdrop|<Dither\b|BackgroundDither/);
    expect(hero).toContain("scanlines");
    expect(hero).not.toMatch(/hero-vignette|radial-gradient|linear-gradient/); // the shade lives in globals.css and fades out before the section's edges (no seam)
  });

  it("one background canvas for the whole landing page, with the fade overlay positioned against the body (it runs under the footer)", () => {
    const page = readFileSync("src/components/landing/LandingPage.tsx", "utf8");
    expect((page.match(/<BackgroundDither \/>/g) ?? []).length).toBe(1);
    expect(page).toMatch(/<main className="[^"]*">\s*<PageFade \/>/);
    expect(page).not.toMatch(/<main className="relative/); // so the fade's containing block is the body
  });

  it("the fade is a pure CSS gradient on a page-length overlay that scrolls with the content (not fixed, no listeners)", () => {
    render(<PageFade />);
    const fade = screen.getByTestId("page-fade");
    expect(fade).toHaveAttribute("aria-hidden", "true");
    for (const c of ["pointer-events-none", "absolute", "h-full"]) expect(fade.className.split(" ")).toContain(c);
    expect(fade.className).not.toMatch(/\bfixed\b/);
    const bg = fade.style.background;
    expect(bg).toMatch(/linear-gradient\(to bottom, transparent 0(px)?, transparent 40vh/); // one continuous gradient from the top
    expect(bg).toMatch(/var\(--bg\) 30%, transparent\) 130vh/); // about a third dark one screen down
    const darkest = Math.max(...Array.from(bg.matchAll(/var\(--bg\) (\d+)%/g), (m) => Number(m[1])));
    expect(darkest).toBeLessThan(80); // never solid: the dither stays visible to the footer
    expect(readFileSync("src/components/landing/PageFade.tsx", "utf8")).not.toMatch(/use client|addEventListener|onScroll/);
  });

  it("the background is bright (--bg-strength 0.9, the owner found 0.35 too dark), and the hero and how-it-works shades keep text off the brightest wave", () => {
    const strength = Number(/--bg-strength:\s*([\d.]+)/.exec(root)![1]);
    expect(strength).toBe(0.9);
    const read = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // the hero text sits straight on the dither under the hero shade (computed in tests/landingHero.test.tsx); the step cards and the section title are metal
    expect(read("src/components/landing/HowItWorks.tsx")).toMatch(/how-shade/); // the title and intro sit on a soft shade (computed in tests/howItWorks.test.tsx)
    // the semi-transparent plates are gone
    for (const f of ["LandingHero", "HowItWorks", "HeroStrip"]) expect(read(`src/components/landing/${f}.tsx`), f).not.toMatch(/var\(--surface-1\)_9\d%/);
  });
;
;

  it("no blend modes or backdrop filters on the background pieces", () => {
    for (const f of ["src/components/BackgroundDither.tsx", "src/components/landing/PageFade.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/mix-blend|backdrop-filter|backdrop-blur/);
    }
  });
});
