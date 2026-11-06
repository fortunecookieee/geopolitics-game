// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameBackground } from "@/components/backdrop/GameBackground";
import Grainient from "@/components/vendor/Grainient";
import { BRIEF_HIGHLIGHT, brightestPixel, GAME_BG_PALETTE, GAME_BG_SETTINGS, GAME_BG_VEIL_PERCENT } from "@/lib/gameBackground";
import { MARKER_HALO, NEON } from "@/lib/globe/colors";
import { contrast } from "./helpers/contrast";

const css = readFileSync("src/app/globals.css", "utf8");
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toLowerCase();
const hex = (v: number[]) => "#" + v.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("");
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v * (1 - t) + b[i] * t); // t of b over a

describe("the palette and the readability of what sits on it", () => {
  it("is the dark orange palette from the brief, and never the bright #f97316 or the pale #fed7aa", () => {
    expect([...GAME_BG_PALETTE]).toEqual(["#090b09", "#1a0d08", "#4a1d0c", "#9a3412", "#b04f17"]); // the highlight is the brief's #c2561a, darkened (see below)
    expect(GAME_BG_PALETTE.join("")).not.toMatch(/f97316|fed7aa/i);
    expect(GAME_BG_PALETTE[0]).toBe("#090b09"); // the page background comes first
  });
  it("uses the brief's settings", () => {
    expect(GAME_BG_SETTINGS).toMatchObject({ type: "linear", angle: 55, flow: 0.8, silk: 0.1, speed: 0.3, grainAmount: 0.05, grainAnimated: false, interactive: false, clickSwirl: false, intro: false, dpr: 1.5 });
  });
  it("the brightest pixel it can produce (the top colour, lifted by the silk and the grain) is bounded, and brighter than the top colour only a little", () => {
    const top = rgb("#b04f17");
    const b = brightestPixel();
    b.forEach((v, i) => {
      expect(v).toBeGreaterThanOrEqual(top[i]);
      expect(v).toBeLessThan(top[i] * 1.1 + 14);
    });
    // a brighter palette would be a brighter bound (the function is not a constant)
    expect(brightestPixel(["#090b09", "#f97316"])[0]).toBeGreaterThan(b[0]);
  });
  it("the veil number in the code is the one in the stylesheet", () => {
    const veil = /@utility board-shade \{[\s\S]*?linear-gradient\(color-mix\(in srgb, var\(--bg\) (\d+)%, transparent\)/.exec(css)!;
    expect(Number(veil[1])).toBe(GAME_BG_VEIL_PERCENT);
  });
  it("text that sits straight on the live background keeps 4.5:1 or better under the veil, on the brightest pixel possible", () => {
    const eff = hex(mix(brightestPixel(), rgb(token("bg")), GAME_BG_VEIL_PERCENT / 100));
    for (const name of ["text", "muted", "grey", "phosphor"]) expect(contrast(token(name), eff), `--${name} on ${eff}`).toBeGreaterThanOrEqual(4.5);
  });
  it("the brief's own highlight #c2561a would have failed: the green links straight on the page fell to 4.3:1, so it was darkened (not the text)", () => {
    const eff = hex(mix(brightestPixel(GAME_BG_PALETTE.map((c) => (c === GAME_BG_PALETTE[4] ? BRIEF_HIGHLIGHT : c))), rgb(token("bg")), GAME_BG_VEIL_PERCENT / 100));
    expect(contrast(token("phosphor"), eff)).toBeLessThan(4.5);
  });
  it("text in the panels keeps 4.5:1 or better even if a panel were only 90% opaque, over the brightest pixel (the panels are in fact fully opaque)", () => {
    const surface = rgb(token("surface-1"));
    const eff = hex(mix(surface, brightestPixel(), 0.1)); // a 90% backing lets 10% of the background through
    for (const name of ["text", "muted", "grey", "phosphor"]) expect(contrast(token(name), eff), `--${name} on ${eff}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("orange"), hex(surface))).toBeGreaterThanOrEqual(4); // orange text is only used on the panel colour itself (DESIGN.md 2), 4.0 or better there
    const metal = /@utility metal-panel \{([\s\S]*?)\n\}\n/.exec(css)![1];
    // the bottom layer of the panel fill is an opaque graphite gradient (the layers above it are a 1.5% grain), so nothing shows through
    expect(metal).toMatch(/linear-gradient\(135deg, var\(--surface-2\) 0%, var\(--surface-1\) 52%, var\(--surface-2\) 100%\);\s*--cut-border/);
  });
  it("the dark orange does not reach the brighter orange tokens or the bright and pale oranges the brief ruled out", () => {
    expect(css).not.toMatch(/f97316|fed7aa/i);
  });
});

describe("the owner markers on the globe", () => {
  it("sand (owner 7) and bronze (owner 10) stay clearly visible: 3:1 or better against the marker's dark backing and the dark ocean, whatever the background", () => {
    for (const slot of ["owner-7", "owner-10"]) {
      expect(contrast(token(slot), MARKER_HALO), `${slot} vs the backing`).toBeGreaterThanOrEqual(3);
      expect(contrast(token(slot), NEON.ocean.core), `${slot} vs the ocean`).toBeGreaterThanOrEqual(3);
      expect(contrast(token(slot), "#" + hex(mix(rgb(token("bg")), brightestPixel(), 0.34)).slice(1)), `${slot} vs the veiled background`).toBeGreaterThanOrEqual(3);
    }
    expect(token("owner-7")).toBe("#e7b375");
    expect(token("owner-10")).toBe("#ae8c3e"); // the stylesheet's bronze (the brief wrote #B2843E, the nearest value used here)
  });
  it("the globe keeps its own dark ocean disc, so the background never shows through it", () => {
    expect(readFileSync("src/lib/globe/scene.ts", "utf8")).toMatch(/ocean = ctx\.createRadialGradient/);
    expect(NEON.ocean.core).toBe("#03060c");
  });
});

// ---------------------------------------------------------------- the vendored component

let mode: "ok" | "none" | "throws" | "badshader" = "ok";
let reduced = false;
let hidden = false;
const frames: FrameRequestCallback[] = [];
const cancelled: number[] = [];
let calls: string[] = [];
const CONSTANTS: Record<string, number> = { COMPILE_STATUS: 35713, LINK_STATUS: 35714, ACTIVE_UNIFORMS: 35718 };

function fakeGl() {
  return new Proxy(
    {},
    {
      get: (_t, key: string) => {
        if (key in CONSTANTS) return CONSTANTS[key];
        if (key === "getShaderParameter") return () => mode === "ok";
        if (key === "getProgramParameter") return (_p: unknown, pname: number) => (pname === CONSTANTS.ACTIVE_UNIFORMS ? 2 : mode === "ok");
        if (key === "getActiveUniform") return (_p: unknown, i: number) => ({ name: i === 0 ? "uTime" : "uRamp[0]" });
        if (key === "getUniformLocation") return (_p: unknown, name: string) => name;
        if (/^create/.test(key)) return () => ({});
        if (/^[A-Z_0-9]+$/.test(key)) return 1;
        return () => void calls.push(key);
      },
    },
  );
}

beforeEach(() => {
  mode = "ok";
  reduced = false;
  hidden = false;
  frames.length = 0;
  cancelled.length = 0;
  calls = [];
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => void cancelled.push(id));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((type: string) => {
    if (type === "2d") return { clearRect() {}, fillRect() {}, getImageData: () => ({ data: [200, 80, 20, 255] }), set fillStyle(_v: string) {} };
    if (mode === "none") return null;
    if (mode === "throws") throw new Error("no webgl");
    return fakeGl();
  }) as never);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 500 });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number; clientHeight?: number }).clientWidth;
  delete (HTMLElement.prototype as { clientWidth?: number; clientHeight?: number }).clientHeight;
  delete (document as { hidden?: boolean }).hidden;
});

const canvas = (c: HTMLElement) => c.querySelector("canvas") as HTMLCanvasElement;

describe("Grainient (vendored React Bits)", () => {
  it("falls back quietly when WebGL2 is missing, throws, or a shader fails: onFailure is told why, the canvas stays transparent, no error", () => {
    const errors = vi.spyOn(console, "error");
    for (const [m, reason] of [["none", "context"], ["throws", "context"], ["badshader", "shader"]] as const) {
      mode = m;
      const onFailure = vi.fn();
      const { container, unmount } = render(<Grainient onFailure={onFailure} {...GAME_BG_SETTINGS} colors={[...GAME_BG_PALETTE]} />);
      expect(onFailure, m).toHaveBeenCalledTimes(1);
      expect(onFailure).toHaveBeenCalledWith(reason);
      expect(canvas(container).style.opacity).not.toBe("1");
      unmount();
    }
    expect(errors).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);
  });
  it("shows the canvas and calls onReady once, after the first drawn frame; a lost context hides it again and calls onFailure('lost')", () => {
    const onReady = vi.fn();
    const onFailure = vi.fn();
    const { container } = render(<Grainient onReady={onReady} onFailure={onFailure} {...GAME_BG_SETTINGS} colors={[...GAME_BG_PALETTE]} />);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(canvas(container).style.opacity).toBe("1");
    act(() => void canvas(container).dispatchEvent(new Event("webglcontextlost", { cancelable: true })));
    expect(onFailure).toHaveBeenCalledWith("lost");
    expect(canvas(container).style.opacity).toBe("0");
  });
  it("starts transparent in the stylesheet (so nothing covers the fallback before the first frame)", () => {
    expect(readFileSync("src/components/vendor/Grainient.css", "utf8")).toMatch(/\.grainient-canvas \{[^}]*opacity: 0;/);
  });
  it("reduced motion: one frame, no loop", () => {
    reduced = true;
    render(<Grainient {...GAME_BG_SETTINGS} colors={[...GAME_BG_PALETTE]} />);
    while (frames.length) act(() => void frames.shift()!(performance.now()));
    expect(calls).toContain("drawArrays");
    expect(frames).toHaveLength(0);
  });
  it("animated: keeps asking for frames; the frame-rate cap and pauseWhile skip drawing but keep the loop; hidden tab and off screen stop it", () => {
    let paused = false;
    render(<Grainient {...GAME_BG_SETTINGS} colors={[...GAME_BG_PALETTE]} pauseWhile={() => paused} />);
    expect(frames.length).toBe(1);
    const draws = () => calls.filter((c) => c === "drawArrays").length;
    act(() => void frames.shift()!(1000));
    const d1 = draws();
    expect(frames.length).toBe(1);
    act(() => void frames.shift()!(1005)); // 5 ms later: under the 30 fps cap, so nothing is drawn
    expect(draws()).toBe(d1);
    expect(frames.length).toBe(1);
    paused = true;
    act(() => void frames.shift()!(1100)); // enough time has passed, but the page said "not now" (it is scrolling)
    expect(draws()).toBe(d1);
    expect(frames.length).toBe(1);
    paused = false;
    act(() => void frames.shift()!(1200));
    expect(draws()).toBeGreaterThan(d1);
    hidden = true;
    act(() => void frames.shift()!(1300)); // a hidden tab draws nothing and stops asking
    expect(frames).toHaveLength(0);
    hidden = false;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(frames.length).toBe(1);
  });
  it("pauses off screen", () => {
    let cb: IntersectionObserverCallback = () => {};
    vi.stubGlobal("IntersectionObserver", class { constructor(c: IntersectionObserverCallback) { cb = c; } observe() {} disconnect() {} unobserve() {} });
    render(<Grainient {...GAME_BG_SETTINGS} colors={[...GAME_BG_PALETTE]} />);
    act(() => void cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    act(() => void frames.shift()!(1000));
    expect(frames).toHaveLength(0);
  });
  it("never calls loseContext(), frees its GPU objects on unmount, and listens to no pointer when it is not interactive", () => {
    const code = readFileSync("src/components/vendor/Grainient.tsx", "utf8");
    expect(code.replace(/\/\/.*$/gm, "")).not.toMatch(/\.loseContext\(\)|WEBGL_lose_context/);
    expect(code).toMatch(/^\/\/ @ts-nocheck/);
    const add = vi.spyOn(window, "addEventListener");
    const { unmount } = render(<Grainient {...GAME_BG_SETTINGS} colors={[...GAME_BG_PALETTE]} />);
    expect(add.mock.calls.some((c) => c[0] === "pointermove")).toBe(false);
    unmount();
    for (const k of ["deleteTexture", "deleteFramebuffer", "deleteVertexArray", "deleteProgram"]) expect(calls).toContain(k);
  });
});

describe("GameBackground", () => {
  it("renders plain markup first: a fixed wrapper with a transparent canvas, no shade yet", () => {
    mode = "none";
    const { container } = render(<GameBackground />);
    const wrap = container.querySelector('[data-testid="game-grainient"]') as HTMLElement;
    expect(wrap.className).toContain("fixed");
    expect(wrap.getAttribute("aria-hidden")).toBe("true");
  });
  it("when WebGL2 is missing it removes the Grainient and the veil, so the static dither stays as it is", () => {
    mode = "none";
    const { container } = render(<GameBackground />);
    const wrap = container.querySelector('[data-testid="game-grainient"]') as HTMLElement;
    expect(wrap.dataset.state).toBe("failed");
    expect(wrap.querySelector("canvas")).toBeNull();
    expect(container.querySelector('[data-testid="game-shade"]')).toBeNull();
  });
  it("when it draws, the veil and vignette go over it", () => {
    const { container } = render(<GameBackground />);
    expect((container.querySelector('[data-testid="game-grainient"]') as HTMLElement).dataset.state).toBe("live");
    expect(container.querySelector('[data-testid="game-shade"]')).not.toBeNull();
  });
  it("is above the static dither and below the shade and the page, only on the board and the result page", () => {
    const code = readFileSync("src/components/backdrop/GameBackground.tsx", "utf8");
    expect(code).toContain("-z-[9]");
    expect(css).toMatch(/@utility board-backdrop \{[\s\S]*?z-index: -10;/);
    expect(css).toMatch(/@utility board-shade \{[\s\S]*?z-index: -8;/);
    expect(readFileSync("src/app/games/[id]/page.tsx", "utf8")).toContain("<GameBackground />");
    expect(css).toMatch(/@utility result-shade \{[\s\S]*?z-index: -8;/);
    expect(readFileSync("src/app/games/[id]/victory/page.tsx", "utf8")).toContain("GameBackground"); // the result page has it too (9.47)
    for (const other of ["src/app/page.tsx", "src/app/layout.tsx", "src/app/games/page.tsx", "src/app/new-game/page.tsx"]) expect(readFileSync(other, "utf8"), other).not.toContain("GameBackground");
  });
});
