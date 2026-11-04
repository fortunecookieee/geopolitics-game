// @vitest-environment jsdom
import "./helpers/dom";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { act, render, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { NUMERALS } from "@/components/landing/StepCard";
import PixelCard from "@/components/vendor/PixelCard";
import { contrast } from "./helpers/contrast";

// The pixel cards draw on a 2D canvas; jsdom has none, so a recording stand-in is used where drawing matters.
let reduced = false;
const drawn: string[] = [];
beforeEach(() => {
  reduced = false;
  drawn.length = 0;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  const fake = new Proxy({}, { get: (_t, k: string) => (k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "getImageData" ? () => ({ data: [27, 172, 61, 255] }) : () => void drawn.push(k)), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => fake) as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("How it works", () => {
  it("has a centred title flanked by thin lines with square dots, a short intro and three steps: Pick, Fight, Win", () => {
    const { container } = render(<HowItWorks />);
    const section = container.querySelector("#how-it-works")!;
    expect(within(section as HTMLElement).getByRole("heading", { level: 2 }).textContent).toBe("How it works");
    expect(section.querySelectorAll('[aria-hidden="true"] > .bg-phosphor.size-1\\.5')).toHaveLength(2); // a square dot at the outer end of each line
    expect(section.querySelectorAll('[aria-hidden="true"] > .h-px')).toHaveLength(2);
    expect(within(section as HTMLElement).getByText(/Three steps from picking a country/)).toBeInTheDocument();
    expect(within(section as HTMLElement).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Pick", "Fight", "Win"]);
    expect(section.querySelectorAll(".pixel-card.step-card")).toHaveLength(3);
  });

  it("cards stack on narrow screens and sit three across from 768px", () => {
    const { container } = render(<HowItWorks />);
    const grid = container.querySelector(".pixel-card")!.parentElement!;
    expect(grid.className).toContain("md:grid-cols-3");
    expect(grid.className).not.toMatch(/(^|\s)grid-cols-3/);
  });

  it("the radar is gone: no component, no fallback, no WebGL path, no stylesheet rule, no mention in src", () => {
    for (const f of ["src/components/Radar.tsx", "src/components/landing/RadarScope.tsx", "src/components/landing/RadarFallback.tsx", "tests/radarFallback.test.tsx"]) expect(existsSync(f), f).toBe(false);
    const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
    const offenders = files("src").filter((f) => /\.(tsx?|css)$/.test(f) && /radar/i.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("the title and intro sit under a soft centred shade: near-white text keeps 4.5:1 on the brightest dither pixel at its edge", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const tok = (n: string) => new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1];
    const strength = Number(/--bg-strength:\s*([\d.]+)/.exec(css)![1]);
    const shade = /\.how-shade::before \{[\s\S]*?radial-gradient\(ellipse (\d+)% (\d+)% at (\d+)% (\d+)%, color-mix\(in srgb, var\(--bg\) (\d+)%, transparent\) 0%, color-mix\(in srgb, var\(--bg\) (\d+)%, transparent\) (\d+)%, transparent 100%\)/.exec(css)!;
    const [rx, , cx, , a0, a1, stop] = [1, 2, 3, 4, 5, 6, 7].map((i) => Number(shade[i]));
    expect(cx).toBe(50); // centred
    // the intro (max-w-xl = 576px) on a 1280px page: its right edge is 288px from the centre, 288 / (50% of 1280) = 0.45 of the radius at most
    const at = 288 / ((rx / 100) * 1280);
    const alpha = (at * 100 <= stop ? a0 + ((a1 - a0) * at * 100) / stop : (a1 * (100 - at * 100)) / (100 - stop)) / 100;
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const bg = rgb(tok("bg"));
    const wave = rgb(tok("dither-wave")).map((v, i) => v * strength + bg[i] * (1 - strength));
    const under = "#" + wave.map((v, i) => Math.round(v * (1 - alpha) + bg[i] * alpha).toString(16).padStart(2, "0")).join("");
    expect(contrast(tok("text"), under)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the step cards (PixelCard settings)", () => {
  const src = readFileSync("src/components/landing/StepCard.tsx", "utf8");
  it("use the brief's settings: square pixels, size 3, gap 6, hover, intro on scroll, opacity 0.35, fade 0.7, click pulse, not a tab stop", () => {
    for (const needle of ['shape="square"', "gap={6}", "pixelSize={3}", 'trigger="hover"', "opacity={0.35}", "fade={0.7}", "clickPulse", "intro", "noFocus", "radius={0}"]) expect(src, needle).toContain(needle);
  });
  it("stagger the intro 0, 150 and 300 ms", () => {
    expect(readFileSync("src/components/landing/HowItWorks.tsx", "utf8")).toContain("introDelay={i * 150}");
  });
  it("take their pixel colours from our tokens (no hex)", () => {
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(src).toContain("var(--phosphor)");
  });
  it("look like our dark panel with cut corners: surface colour, a clip-path, no rounded corners, no heavy border", () => {
    const css = readFileSync("src/components/landing/StepCard.css", "utf8");
    expect(css).toMatch(/--pixel-card-surface: var\(--surface-1\)/);
    expect(css).toMatch(/clip-path: polygon\(/);
    expect(css).toMatch(/border-radius: 0;/);
    expect(css).not.toMatch(/border: /);
  });
  it("the pixel numerals are seven rows of seven", () => {
    for (const n of [1, 2, 3] as const) {
      expect(NUMERALS[n]).toHaveLength(7);
      for (const row of NUMERALS[n]) expect(row).toHaveLength(7);
    }
  });
});

describe("PixelCard (vendored React Bits)", () => {
  it("is not a tab stop by default, and takes no keyboard focus effect", () => {
    const { container } = render(<PixelCard colors="#fff">x</PixelCard>);
    const card = container.querySelector(".pixel-card")!;
    expect(card).not.toHaveAttribute("tabindex");
    render(<PixelCard colors="#fff" noFocus={false} className="tab">y</PixelCard>);
    expect(document.querySelector(".pixel-card.tab")).toHaveAttribute("tabindex", "0");
  });

  it("the server markup is identical every time (the pixels are only drawn after mount)", () => {
    const a = renderToString(<PixelCard colors={["var(--phosphor)"]} glowColor="var(--phosphor)">x</PixelCard>);
    expect(a).toBe(renderToString(<PixelCard colors={["var(--phosphor)"]} glowColor="var(--phosphor)">x</PixelCard>));
    expect(a).not.toContain("data-active");
    expect(a).toContain("pixel-card-canvas");
  });

  it("reduced motion: the pixels are drawn once as a still frame and no animation loop is started", () => {
    reduced = true;
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
    render(<PixelCard colors={["#fff"]} gap={6} pixelSize={3}>x</PixelCard>);
    act(() => void frames.shift()?.(16));
    expect(raf).toHaveBeenCalledTimes(1); // the one frame; it never asks for another
    expect(frames).toHaveLength(0);
    expect(document.querySelector(".pixel-card")).toHaveAttribute("data-active"); // shown, and it stays shown
  });

  it("pauses off screen, guards missing observers, and never calls loseContext()", () => {
    const code = readFileSync("src/components/vendor/PixelCard.tsx", "utf8");
    expect(code).toMatch(/new IntersectionObserver/);
    expect(code).toMatch(/typeof IntersectionObserver === 'undefined'/);
    expect(code).not.toMatch(/\.loseContext\(\)/);
    expect(code).toMatch(/^\/\/ @ts-nocheck/);
  });
});
