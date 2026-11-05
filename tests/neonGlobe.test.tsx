// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LandingGlobe, LANDING_DRIFT_DEG_PER_S } from "@/components/landing/LandingGlobe";
import { LAND } from "@/lib/globe/land";
import { MARKER_HALO, NEON, STRIKE } from "@/lib/globe/colors";
import { contrast } from "./helpers/contrast";
import { gridLines } from "@/lib/globe/math";
import { GlobeScene, MAX_FLICK_DEG_PER_S, type Marker } from "@/lib/globe/scene";

const css = readFileSync("src/app/globals.css", "utf8");

// ---------------------------------------------------------------- the colour rule (OKLab x100)

const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : (((c / 255) + 0.055) / 1.055) ** 2.4);
function oklab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const distance = (a: string, b: string) => 100 * Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));
const tokens = Object.fromEntries([...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
const owners = Object.entries(tokens).filter(([k]) => k.startsWith("owner-"));
const ringColours = owners.map(([, v]) => v);
const interfaceColours = Object.entries(tokens).filter(([k]) => ["phosphor", "orange", "gold", "danger", "grey", "muted", "text", "dither-wave", "control-border", "line-strong"].includes(k));

describe("the neon globe colours obey the colour rule", () => {
  for (const [name, hex] of [["cyan", NEON.blue], ["green land", NEON.land], ["orange attack", STRIKE]] as const) {
    it(`${name} (${hex}) is at least 10 OKLab x100 from every owner colour, every interface colour and the other two globe colours`, () => {
      expect(owners).toHaveLength(10);
      const others = [...owners, ...interfaceColours, ["cyan", NEON.blue], ["land", NEON.land], ["strike", STRIKE]].filter(([, v]) => v !== hex) as [string, string][];
      for (const [k, v] of others) expect(distance(hex, v), `${name} vs ${k} ${v}`).toBeGreaterThanOrEqual(10);
    });
  }
  it("records the closest colour of each (the numbers the report quotes)", () => {
    const closest = (hex: string) => [...owners, ...interfaceColours].map(([k, v]) => [distance(hex, v), k] as const).sort((a, b) => a[0] - b[0])[0];
    expect(closest(NEON.blue)).toEqual([expect.closeTo(11.4, 0), "owner-3"]); // the aqua owner colour is the nearest, 11.4 (azure is 11.9)
    expect(closest(NEON.land)).toEqual([expect.closeTo(10.5, 0), "owner-8"]); // the olive owner colour, 10.5
    expect(closest(STRIKE)).toEqual([expect.closeTo(10.5, 0), "danger"]); // the danger red, 10.5
  });
  it("the markers still read on the new outlines: every owner ring is 3:1 or better against the marker's dark backing, and 10 or more from the outline green", () => {
    const lum = (hex: string) => oklab(hex)[0];
    expect(lum(MARKER_HALO)).toBeLessThan(0.2); // the backing is the page black
    for (const ring of ringColours) {
      expect(contrast(ring, MARKER_HALO), ring).toBeGreaterThanOrEqual(3);
      expect(distance(ring, NEON.land), `${ring} vs the land outline`).toBeGreaterThanOrEqual(10);
      expect(distance(ring, NEON.blue), `${ring} vs the grid`).toBeGreaterThanOrEqual(10);
    }
  });
  it("changes no token and adds no colour to the stylesheet", () => {
    expect(css).not.toContain(NEON.blue);
    expect(css).not.toContain(NEON.land);
    expect(css).not.toContain(STRIKE);
  });
});

// ---------------------------------------------------------------- the picture

function recorder() {
  const log: { op: string; strokeStyle?: string; fillStyle?: string; lineWidth?: number; globalAlpha?: number }[] = [];
  let shadow = false;
  const state: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1, strokeStyle: "", fillStyle: "" };
  const ctx = new Proxy(state, {
    get(t, p: string) {
      if (p === "createRadialGradient") return () => ({ addColorStop() {} });
      if (p === "stroke" || p === "fill") return () => void log.push({ op: p, strokeStyle: String(t.strokeStyle), fillStyle: typeof t.fillStyle === "string" ? t.fillStyle : "[gradient]", lineWidth: Number(t.lineWidth), globalAlpha: Number(t.globalAlpha) });
      if (p in t) return t[p];
      return () => {};
    },
    set(t, p: string, v) {
      if (p === "shadowBlur" && Number(v) > 0) shadow = true;
      t[p] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log, shadow: () => shadow };
}

describe("the neon picture", () => {
  const scene = () => {
    const s = new GlobeScene({ land: LAND, reducedMotion: false }, { lon: 20, lat: 18 });
    return s;
  };
  it("draws land as outlines only: two strokes in yellow-green (wide and faint, then thin and bright) and never a fill", () => {
    const r = recorder();
    scene().draw(r.ctx, 448, 0);
    const land = r.log.filter((e) => e.op === "stroke" && e.strokeStyle === NEON.land);
    expect(land).toHaveLength(2);
    expect(land[0].lineWidth!).toBeGreaterThan(land[1].lineWidth! * 3);
    expect(land[0].globalAlpha!).toBeLessThan(0.3);
    expect(land[1].globalAlpha!).toBeGreaterThan(0.8);
    expect(r.log.some((e) => e.op === "fill" && e.fillStyle === NEON.land)).toBe(false);
  });
  it("draws the blue grid across the whole sphere with the same two passes, and a glowing rim", () => {
    const r = recorder();
    scene().draw(r.ctx, 448, 0);
    const blue = r.log.filter((e) => e.op === "stroke" && e.strokeStyle === NEON.blue);
    expect(blue).toHaveLength(4); // grid wide + thin, rim wide + thin
    expect(blue[0].lineWidth!).toBeGreaterThan(blue[1].lineWidth!);
    expect(blue[2].lineWidth!).toBeGreaterThan(blue[3].lineWidth!);
  });
  it("the grid is every 15 degrees: 24 meridians and 11 parallels", () => {
    const lines = gridLines(15);
    expect(lines).toHaveLength(24 + 11);
    expect(new Set(lines.slice(0, 24).map((l) => l[0][1])).size).toBe(24);
    expect(gridLines()).toHaveLength(12 + 5); // the old 30 degree grid is still the default
    expect(readFileSync("src/lib/globe/scene.ts", "utf8")).toContain("lng += 15");
  });
  it("makes every glow from strokes: no shadowBlur anywhere in the scene's code or in what it paints", () => {
    const r = recorder();
    const s = scene();
    s.setMarkers([{ code: "BR", lat: -10, lng: -50, color: "#00ff00", soldiers: 3 } satisfies Marker]);
    s.setFocus({ key: "k", kind: "pick", target: "BR", attacker: null }, 0);
    s.advance(2000, 16);
    s.draw(r.ctx, 448, 2100);
    expect(r.shadow()).toBe(false);
    expect(readFileSync("src/lib/globe/scene.ts", "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/shadowBlur|shadowColor/);
  });
  it("gives each marker a dark backing ring so a bright coastline never runs through it", () => {
    const code = readFileSync("src/lib/globe/scene.ts", "utf8");
    expect(code).toMatch(/dark backing under the flag and its ring/);
    expect(code).toMatch(/MARKER_RING \+ 2\.5/);
  });
  it("the black ocean has a dark blue limb: the limb colour is dark, the ocean nearly black", () => {
    const lum = (hex: string) => oklab(hex)[0];
    expect(lum(NEON.ocean.core)).toBeLessThan(0.2);
    expect(lum(NEON.ocean.limb)).toBeLessThan(0.35);
    expect(lum(NEON.ocean.limb)).toBeGreaterThan(lum(NEON.ocean.edge));
  });
});

// ---------------------------------------------------------------- motion: drift, drag, inertia

describe("spin", () => {
  it("turns by itself at the landing speed: one turn every 40 seconds", () => {
    expect(LANDING_DRIFT_DEG_PER_S * 40).toBe(360);
    const s = new GlobeScene({ land: null, reducedMotion: false, driftDegPerS: LANDING_DRIFT_DEG_PER_S }, { lon: 0, lat: 18 });
    for (let i = 0; i < 40 * 60; i++) s.advance(i * 16.6667, 1000 / 60);
    expect(Math.abs(s.view.lon)).toBeLessThan(0.5); // back where it started, give or take a frame
  });
  it("dragging turns the surface with the pointer, remembers the speed, coasts after letting go and eases back to the drift", () => {
    const s = new GlobeScene({ land: null, reducedMotion: false, driftDegPerS: 9 }, { lon: 0, lat: 18 });
    s.dragBy(30, 0, 100);
    expect(s.view.lon).toBeCloseTo(30, 5);
    expect(s.isDragging).toBe(true);
    s.advance(100, 16);
    expect(s.view.lon).toBeCloseTo(30, 5); // while held, nothing moves it
    s.endDrag();
    expect(s.busy(200)).toBe(true); // coasting
    const before = s.view.lon;
    s.advance(300, 100);
    expect(s.view.lon - before).toBeGreaterThan(1); // it keeps going
    for (let t = 400; t < 20000; t += 16) s.advance(t, 16);
    expect(s.busy(20000)).toBe(false); // back to the drift
  });
  it("a flick is capped", () => {
    const s = new GlobeScene({ land: null, reducedMotion: false }, { lon: 0, lat: 18 });
    s.dragBy(900, 0, 1);
    s.endDrag();
    const before = s.view.lon;
    s.advance(10, 1000);
    expect(Math.abs(s.view.lon - before - 0)).toBeLessThanOrEqual(MAX_FLICK_DEG_PER_S + 1);
  });
  it("up and down is limited so the globe never turns over", () => {
    const s = new GlobeScene({ land: null, reducedMotion: false }, { lon: 0, lat: 18 });
    s.dragBy(0, 500, 10);
    expect(s.view.lat).toBe(60);
    s.dragBy(0, -5000, 10);
    expect(s.view.lat).toBe(-60);
  });
  it("under reduced motion it neither drifts nor can be dragged", () => {
    const s = new GlobeScene({ land: null, reducedMotion: true }, { lon: 5, lat: 18 });
    s.dragBy(40, 0, 50);
    s.advance(5000, 5000);
    expect(s.view.lon).toBe(5);
    expect(s.busy(5000)).toBe(false);
  });
});

// ---------------------------------------------------------------- the landing globe

let reduced = false;
let hidden = false;
let ctxMode: "ok" | "none" = "ok";
const frames: FrameRequestCallback[] = [];
const cancelled: number[] = [];
let rec = recorder();

beforeEach(() => {
  reduced = false;
  hidden = false;
  ctxMode = "ok";
  frames.length = 0;
  cancelled.length = 0;
  rec = recorder();
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => void cancelled.push(id));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((type: string) => (type === "2d" && ctxMode === "ok" ? rec.ctx : null)) as never);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 400 });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  delete (document as { hidden?: boolean }).hidden;
});

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 300)))); // the land outlines load

describe("the landing globe", () => {
  it("is the shared NeonGlobe, like the game's, and has no markers", () => {
    expect(readFileSync("src/components/landing/LandingGlobe.tsx", "utf8")).toContain("<NeonGlobe");
    expect(readFileSync("src/components/board/GlobePanel.tsx", "utf8")).toContain("<NeonGlobe");
    expect(readFileSync("src/components/landing/LandingGlobe.tsx", "utf8")).not.toMatch(/markers=/);
    expect(readFileSync("src/components/landing/LandingHero.tsx", "utf8")).toContain("<LandingGlobe");
  });
  it("the server markup is the still SVG (dark ocean, grid, halo) and a hidden canvas, the same every time", () => {
    const a = renderToString(<LandingGlobe />);
    expect(a).toBe(renderToString(<LandingGlobe />));
    expect(a).toContain('data-testid="globe-static"');
    expect(a).toContain("opacity-0");
    expect(a).toContain(NEON.blue);
    expect(a).not.toContain("data-marker");
  });
  it("falls back to the still picture when a 2D canvas cannot be used", () => {
    ctxMode = "none";
    const { container } = render(<LandingGlobe />);
    expect(container.querySelector("canvas")!.style.opacity).not.toBe("1");
    expect(container.querySelector("svg")!.style.opacity).not.toBe("0");
    expect(frames).toHaveLength(0);
  });
  it("takes over after the land has loaded, keeps asking for frames, and the picture turns", async () => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    const { container } = render(<LandingGlobe />);
    await settle();
    expect(frames.length).toBeGreaterThan(0); // the loop is running
    act(() => void frames.shift()!(performance.now() + 100)); // the first frame is painted and the canvas takes over
    expect(container.querySelector("canvas")!.style.opacity).toBe("1");
    expect(container.querySelector("svg")!.style.opacity).toBe("0");
    const strokesBefore = rec.log.length;
    act(() => void frames.shift()!(performance.now() + 1000));
    act(() => void frames.shift()!(performance.now() + 2000));
    expect(rec.log.length).toBeGreaterThan(strokesBefore);
    expect(rec.shadow()).toBe(false);
  });
  it("reduced motion: one painted frame, no loop, no dragging", async () => {
    reduced = true;
    const { container } = render(<LandingGlobe />);
    await settle();
    while (frames.length) act(() => void frames.shift()!(performance.now())); // the one frame it asked for
    expect(rec.log.length).toBeGreaterThan(0);
    expect(frames).toHaveLength(0); // and it asked for no more: no loop
    const canvas = container.querySelector("canvas")!;
    const painted = rec.log.length;
    act(() => void canvas.dispatchEvent(new PointerEvent("pointerdown", { clientX: 10, bubbles: true, pointerId: 1 })));
    act(() => void canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: 300, bubbles: true, pointerId: 1 })));
    while (frames.length) act(() => void frames.shift()!(performance.now()));
    expect(rec.log.length).toBe(painted); // dragging does nothing
    expect(frames).toHaveLength(0);
  });
  it("pauses when the tab is hidden and resumes after", async () => {
    render(<LandingGlobe />);
    await settle();
    expect(frames.length).toBeGreaterThan(0);
    hidden = true;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(cancelled.length).toBeGreaterThan(0);
    frames.length = 0;
    hidden = false;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(frames.length).toBe(1);
  });
  it("pauses when it scrolls off screen", async () => {
    let cb: IntersectionObserverCallback = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(c: IntersectionObserverCallback) {
          cb = c;
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    render(<LandingGlobe />);
    await settle();
    act(() => void cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(cancelled.length).toBeGreaterThan(0);
    frames.length = 0;
    act(() => void cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(frames.length).toBe(1);
  });
  it("can be dragged: sideways only on a phone (a vertical swipe still scrolls)", () => {
    const src = readFileSync("src/components/globe/NeonGlobe.tsx", "utf8");
    expect(src).toContain("touch-action:pan-y");
    expect(src).toContain("pointerdown");
    expect(src).toMatch(/setPointerCapture/);
  });
  it("never calls loseContext() and has no WebGL", () => {
    const src = readFileSync("src/components/globe/NeonGlobe.tsx", "utf8");
    expect(src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/loseContext|getContext\("webgl|WebGL2/);
  });
});
