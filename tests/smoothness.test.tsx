// @vitest-environment jsdom
import "./helpers/dom";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isScrolling, SCROLL_IDLE_MS, subscribeScrolling } from "@/lib/scrollState";

const css = readFileSync("src/app/globals.css", "utf8");

describe("scroll state (what the canvases slow down for)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is still, then scrolling on the first scroll event, then still again 150 ms after the last one; subscribers hear two changes, not one per event", () => {
    const heard: boolean[] = [];
    const stop = subscribeScrolling(() => heard.push(isScrolling()));
    expect(isScrolling()).toBe(false);
    act(() => void window.dispatchEvent(new Event("scroll")));
    act(() => void window.dispatchEvent(new Event("scroll")));
    act(() => void vi.advanceTimersByTime(SCROLL_IDLE_MS - 10));
    act(() => void window.dispatchEvent(new Event("scroll"))); // the quiet period starts again
    act(() => void vi.advanceTimersByTime(SCROLL_IDLE_MS - 10));
    expect(isScrolling()).toBe(true);
    act(() => void vi.advanceTimersByTime(20));
    expect(isScrolling()).toBe(false);
    expect(heard).toEqual([true, false]);
    stop();
  });

  it("uses one passive listener, added with the first subscriber and removed with the last", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const a = subscribeScrolling(() => {});
    const b = subscribeScrolling(() => {});
    expect(add.mock.calls.filter((c) => c[0] === "scroll")).toHaveLength(1);
    expect(add.mock.calls.find((c) => c[0] === "scroll")![2]).toEqual({ passive: true });
    a();
    expect(remove.mock.calls.filter((c) => c[0] === "scroll")).toHaveLength(0);
    b();
    expect(remove.mock.calls.filter((c) => c[0] === "scroll")).toHaveLength(1);
    vi.restoreAllMocks();
  });
});

describe("the canvases", () => {
  it("the dither slows to 12 frames a second while the page scrolls, and the hero globe holds its frame", () => {
    const bg = readFileSync("src/components/BackgroundDither.tsx", "utf8");
    expect(bg).toContain("export const SCROLL_FPS = 12;");
    expect(bg).toContain("maxFps={scrolling ? SCROLL_FPS : narrow ? 30 : undefined}");
    expect(readFileSync("src/components/landing/HeroGlobe.tsx", "utf8")).toMatch(/if \(isScrolling\(\)\) return;/);
  });
  it("the vendored canvases still pause off screen and in a hidden tab", () => {
    expect(readFileSync("src/components/Dither.tsx", "utf8")).toMatch(/IntersectionObserver[\s\S]*visibilitychange|visibilitychange[\s\S]*IntersectionObserver/);
    expect(readFileSync("src/components/landing/HeroGlobe.tsx", "utf8")).toMatch(/onScreen[\s\S]*document\.hidden/);
  });
});

describe("no expensive repaints", () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? sources(join(dir, n)) : [join(dir, n)]));
  }
  it("no backdrop-filter or backdrop-blur anywhere in src (stylesheets and components)", () => {
    const offenders = sources("src").filter((f) => /\.(tsx?|css)$/.test(f) && /backdrop-filter|backdrop-blur/.test(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")));
    expect(offenders).toEqual([]);
  });
  it("will-change is not used (nothing here needs a promoted layer); only the unused, vendored ReflectiveCard stylesheet still has it", () => {
    expect(sources("src").filter((f) => /\.(tsx?|css)$/.test(f) && /will-change/.test(readFileSync(f, "utf8")))).toEqual([join("src", "components", "ReflectiveCard.css")]);
  });
  it("the route fade and the card/hero motion animate opacity or transform only", () => {
    const route = /@keyframes route-in \{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(route).toMatch(/opacity: 0;/);
    expect(route).not.toMatch(/width|height|top|left|margin|padding|filter|box-shadow/);
    expect(/@keyframes battle-pop \{([\s\S]*?)\n\}\n/.exec(css)![1]).not.toMatch(/width|height|top|left|margin|padding|filter|box-shadow/);
  });
});

describe("hover and press transitions (150 to 250 ms, ease-out) and the route fade", () => {
  it("every transition in the stylesheet is 150 to 250 ms with ease-out, except the boot screen's 300 ms fade and the reduced-motion reset", () => {
    const rules = [...css.matchAll(/transition(?:-duration)?:\s*([^;]*?);/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
    const checked = rules.filter((r) => !/^0\.01ms/.test(r) && r !== "none" && !/^opacity 300ms ease-out$/.test(r));
    expect(checked.length).toBeGreaterThan(4);
    for (const r of checked) {
      for (const ms of r.match(/\d+(?:\.\d+)?ms/g) ?? []) expect(parseFloat(ms), r).toBeGreaterThanOrEqual(150);
      for (const ms of r.match(/\d+(?:\.\d+)?ms/g) ?? []) expect(parseFloat(ms), r).toBeLessThanOrEqual(250);
      if (/\d+ms/.test(r) && /ease/.test(r)) expect(r, r).toMatch(/ease-out/);
    }
    for (const f of ["src/components/vendor/SpecularButton.css", "src/components/vendor/PixelCard.css"]) {
      for (const m of readFileSync(f, "utf8").matchAll(/transition:\s*([^;]*);/g)) if (m[1].trim() !== "none") expect(m[1], f).toMatch(/\b(150|180|200|250)ms ease-out\b/);
    }
    expect(readFileSync("src/components/ui/button.tsx", "utf8")).toContain("transition-transform duration-150 ease-out");
  });
  it("a page fades in on every route change: the <main> animation is opacity, 200 ms ease-out, and off under reduced motion", () => {
    expect(css).toMatch(/\nmain \{\s*animation: route-in 200ms ease-out;\s*\}/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*main \{\s*animation: none;/);
  });
  it("anchor links glide (scroll-behavior: smooth), Next.js is told, and reduced motion turns it off", () => {
    expect(css).toMatch(/scroll-behavior: smooth;/);
    expect(css).toMatch(/scroll-behavior: auto !important;/);
    expect(readFileSync("src/app/layout.tsx", "utf8")).toContain('data-scroll-behavior="smooth"');
  });
});
