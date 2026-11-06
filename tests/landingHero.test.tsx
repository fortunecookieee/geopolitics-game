// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { HeroGlobe } from "@/components/landing/HeroGlobe";
import { HeroStrip } from "@/components/landing/HeroStrip";
import { LandingHero } from "@/components/landing/LandingHero";
import { PIXEL_GREEN } from "@/lib/globe/colors";
import { project } from "@/lib/globe/math";
import { dotGrid, heroView, HERO_DOTS, HERO_STILL, HERO_TURN_MS, isLand, MASK_H, MASK_W, unproject, unwrapRing } from "@/lib/globe/hero";
import { contrast } from "./helpers/contrast";
import { fakeAuthService } from "./helpers/fakeAuth";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

function hero(user: { uid: string } | null) {
  const fake = fakeAuthService();
  render(
    <AuthProvider service={fake.service}>
      <LandingHero />
    </AuthProvider>,
  );
  act(() => fake.announce(user as never));
}

describe("the landing hero", () => {
  it("has the eyebrow, the three-line headline, the tagline and two buttons; no box around the text, no briefing, no campaign card", () => {
    hero(null);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect([...h1.children].map((c) => c.textContent)).toEqual(["Ten nations.", "One world.", "One winner."]);
    expect(h1.children[2].className).toContain("hl-phosphor"); // the last line is green
    expect(h1.className).toContain("md:!text-[4.7rem]"); // about 75px on desktop
    expect(screen.getByText(/GeoDominion · world conquest/)).toBeInTheDocument();
    const tagline = screen.getByText(/Choose your nation, build your military strength/);
    expect(tagline.textContent).toMatch(/battle for global domination\. Every country has a\s+population\./);
    const bold = within(tagline).getByText("Every decision has consequences.");
    expect(bold.tagName).toBe("STRONG");
    expect(bold.className).toContain("block"); // on its own line
    expect(screen.queryByText(/briefing/i)).not.toBeInTheDocument();
    expect(document.querySelector(".metal-panel")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
  it("the primary goes to the sign-up page for a visitor; the outlined one goes to How it works", () => {
    hero(null);
    const primary = screen.getByRole("link", { name: /start a campaign/i });
    expect(primary).toHaveAttribute("href", "/signup");
    expect(primary.className).toContain("specular-button");
    const how = screen.getByRole("link", { name: /how it works/i });
    expect(how).toHaveAttribute("href", "#how-it-works");
    expect(how.className).not.toContain("--fill-action");
    expect(how.className).toContain("--control-border");
  });
  it("signed in, the primary goes to /new-game as before", () => {
    hero({ uid: "u1" });
    expect(screen.getByRole("link", { name: /start a campaign/i })).toHaveAttribute("href", "/new-game");
  });
  it("only the primary button is orange: no other orange in the hero pieces", () => {
    for (const f of ["LandingHero", "HeroStrip", "HeroGlobe", "LabelChip"]) {
      const src = readFileSync(`src/components/landing/${f}.tsx`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(src, f).not.toMatch(/orange|fill-action/);
    }
  });
  it("near-white text keeps 4.5:1 or better on the dither under the hero shade, even on the brightest dither pixel at the text's right edge", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const tok = (n: string) => new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1];
    const strength = Number(/--bg-strength:\s*([\d.]+)/.exec(css)![1]);
    const shade = /\.hero-shade::before \{[\s\S]*?radial-gradient\(ellipse ([\d]+)% ([\d]+)% at ([\d]+)% ([\d]+)%, color-mix\(in srgb, var\(--bg\) (\d+)%, transparent\) 0%, color-mix\(in srgb, var\(--bg\) (\d+)%, transparent\) (\d+)%, transparent 100%\)/.exec(css)!;
    const [rx, , cx, , a0, a1, stop] = [1, 2, 3, 4, 5, 6, 7].map((i) => Number(shade[i]));
    const at = 0.56; // the right edge of the tagline, as a fraction of the shade's radius (1280px and 1920px wide pages)
    const alpha = (at * 100 <= stop ? a0 + ((a1 - a0) * at * 100) / stop : (a1 * (100 - at * 100)) / (100 - stop)) / 100;
    expect(rx).toBeGreaterThan(50);
    expect(cx).toBeLessThan(25);
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const bg = rgb(tok("bg"));
    const wave = rgb(tok("dither-wave")).map((v, i) => v * strength + bg[i] * (1 - strength));
    const under = wave.map((v, i) => v * (1 - alpha) + bg[i] * alpha);
    const hex = "#" + under.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
    expect(contrast(tok("text"), hex)).toBeGreaterThanOrEqual(4.5);
    // only near-white text sits straight on the dither (muted grey would not keep 4.5:1 there)
    expect(readFileSync("src/components/landing/LandingHero.tsx", "utf8")).not.toMatch(/text-muted|text-grey|text-faint/);
  });
});

describe("the row of two framed boxes", () => {
  it("shows the shape of the game and four display-only chips; the rival box is gone", () => {
    render(<HeroStrip />);
    const strip = screen.getByTestId("hero-strip");
    expect(strip.children).toHaveLength(2);
    expect(within(strip).getByText("10 nations · 9 rivals · hold all ten")).toBeInTheDocument();
    const chips = within(strip).getAllByRole("listitem").map((li) => li.textContent);
    expect(chips).toEqual(["Reinforce", "Attack", "Transfer", "Conquer"]);
    expect(within(strip).queryByRole("button")).not.toBeInTheDocument();
    expect(within(strip).queryByRole("link")).not.toBeInTheDocument();
    expect(within(strip).queryByText(/aggressive rival|borders look weak/i)).not.toBeInTheDocument();
  });
});

describe("the pixel globe", () => {
  it("is drawn in the interface green (the --phosphor token), not teal", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(/--phosphor:\s*(#[0-9a-fA-F]{6})/.exec(css)![1].toLowerCase()).toBe(PIXEL_GREEN.toLowerCase());
    const src = readFileSync("src/lib/globe/hero.ts", "utf8");
    expect(src).not.toMatch(/GLOBE_GREENS|#219791|#43A185|arc\(|createRadialGradient/); // no smooth circles or gradients: square dots only
    expect(src).toContain("fillRect");
  });
  it("the dot grid is square, centred and round", () => {
    const grid = dotGrid();
    expect(grid.length).toBeGreaterThan(HERO_DOTS * HERO_DOTS * 0.7);
    expect(grid.length).toBeLessThan(HERO_DOTS * HERO_DOTS * 0.8);
    expect(grid.every((d) => d.x * d.x + d.y * d.y <= 0.97)).toBe(true);
    expect(Math.abs(grid.reduce((a, d) => a + d.x, 0))).toBeLessThan(1e-6);
  });
  it("turns screen positions back into places on the earth (the inverse of the game globe's projection)", () => {
    const view = { lon: 20, lat: 18 };
    for (const [lat, lng] of [[0, 20], [48, 2], [-34, 18], [10, 60], [60, -10]] as const) {
      const p = project(lat, lng, view);
      const back = unproject(p.x, p.y, view)!;
      expect(back.lat).toBeCloseTo(lat, 5);
      expect(back.lng).toBeCloseTo(lng, 5);
    }
    expect(unproject(1.2, 0, view)).toBeNull();
  });
  it("land lookups use a degree-sized mask", () => {
    const mask = new Uint8Array(MASK_W * MASK_H);
    mask[79 * MASK_W + 200] = 1; // the cell from 10 to 11 degrees north, 20 to 21 east
    expect(isLand(mask, 10.5, 20.5)).toBe(true);
    expect(isLand(mask, -40, -100)).toBe(false);
    expect(isLand(mask, 10.5, 20.5 + 360)).toBe(true); // longitudes wrap
  });
  it("land rings are unwrapped across the date line and closed along the pole when they go all the way round", () => {
    const across = unwrapRing([170, 60, -170, 62, -170, 70, 170, 68], 1);
    expect(across.map((p) => p[0])).toEqual([170, 190, 190, 170]); // no jump of 340 degrees
    const ring: number[] = [];
    for (let lng = -180; lng <= 180; lng += 60) ring.push(lng, -70);
    const round = unwrapRing(ring, 1);
    expect(round.slice(-2)).toEqual([[180, -90], [-180, -90]]);
  });
});

describe("the pixel globe turns (regression: the SVG variable once shadowed the `still` prop, so it never moved)", () => {
  it("with motion allowed and the tab visible it keeps asking for frames and its picture changes as time passes", async () => {
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    // land in stripes of longitude, so a turning earth changes which dots are bright
    const stripes = () => {
      const d = new Uint8ClampedArray(MASK_W * MASK_H * 4);
      for (let i = 0; i < MASK_W * MASK_H; i++) d[i * 4 + 3] = (i % MASK_W) % 40 < 20 ? 255 : 0;
      return d;
    };
    const seen: number[][] = [];
    let current: number[] = [];
    const fake = new Proxy({}, { get: (_t, k: string) => (k === "clearRect" ? () => { current = []; seen.push(current); } : k === "fillRect" ? (...a: number[]) => void current.push(a[0], a[1], a[2]) : k === "getImageData" ? () => ({ data: stripes() }) : () => 1), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => fake) as never);
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 400 });
    render(<HeroGlobe />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 1500)))); // the land outlines load
    expect(frames.length).toBeGreaterThan(0); // the loop is running
    const t0 = performance.now();
    act(() => void frames.shift()!(t0 + 40));
    act(() => void frames.shift()!(t0 + 20000));
    const [a, b] = seen.slice(-2);
    expect(a.length).toBeGreaterThan(100);
    expect(a).not.toEqual(b); // 20 s later the earth has turned
    expect(frames.length).toBeGreaterThan(0); // and it keeps going
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    delete (document as { hidden?: boolean }).hidden;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it("the `still` prop holds one frame, and the SVG variable has its own name", () => {
    const src = readFileSync("src/components/landing/HeroGlobe.tsx", "utf8");
    expect(src).toContain("const staticSvg = box.querySelector");
    expect(src).not.toMatch(/const still = box/);
  });
});

describe("the hero globe", () => {
  it("the server markup is the still SVG and a hidden canvas, the same every time (no hydration mismatch)", () => {
    const a = renderToString(<HeroGlobe />);
    expect(a).toBe(renderToString(<HeroGlobe />));
    expect(a).toContain('data-testid="hero-globe-static"');
    expect(a).toContain('aria-hidden="true"');
    expect(a).toContain("opacity-0");
  });
  it("uses a flat 2D canvas only, never WebGL, and pauses off screen and in a hidden tab", () => {
    const src = readFileSync("src/components/landing/HeroGlobe.tsx", "utf8");
    expect(src).toContain('getContext("2d")');
    expect(src).not.toMatch(/getContext\(\s*["']webgl|experimental-webgl/i);
    expect(src).toMatch(/IntersectionObserver/);
    expect(src).toMatch(/visibilitychange/);
    expect(src).toMatch(/prefers-reduced-motion/);
    expect(src).toMatch(/cancelAnimationFrame/);
  });
  it("turns slowly and the still picture is a fixed view", () => {
    expect(heroView(0)).toEqual(HERO_STILL);
    expect(heroView(HERO_TURN_MS / 2).lon).toBeCloseTo(HERO_STILL.lon + 180, 5);
    expect(HERO_TURN_MS).toBeGreaterThanOrEqual(60000);
  });
  it("under reduced motion it draws once and never starts the loop", async () => {
    const raf = vi.spyOn(window, "requestAnimationFrame");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
    const calls: string[] = [];
    const fake = { setTransform: () => calls.push("t"), clearRect: () => calls.push("clear"), createRadialGradient: () => ({ addColorStop() {} }), beginPath() {}, arc() {}, fill: () => calls.push("fill"), fillRect: () => calls.push("fill"), stroke() {}, moveTo() {}, lineTo() {}, set fillStyle(_v: unknown) {}, set strokeStyle(_v: unknown) {}, set lineWidth(_v: unknown) {}, set globalAlpha(_v: unknown) {}, set lineCap(_v: unknown) {}, set lineJoin(_v: unknown) {}, set shadowColor(_v: unknown) {}, set shadowBlur(_v: unknown) {} };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fake as never);
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 400 });
    render(<HeroGlobe />);
    expect(calls).toContain("fill"); // the still frame
    expect(raf).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  });
});
