// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChromeGlobe } from "@/components/landing/ChromeGlobe";
import { advanceSpin, auraFor, AUTO_SPEED, AUTO_TURN_S, CHROME, dragSpin, EASE_S, FRAGMENT, hexToVec3, MAX_SPEED, UNIFORMS, VERTEX } from "@/lib/globe/chrome";

const css = readFileSync("src/app/globals.css", "utf8");
const componentSource = readFileSync("src/components/landing/ChromeGlobe.tsx", "utf8");

function hue(hex: string): number {
  const [r, g, b] = hexToVec3(hex);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe("spin", () => {
  it("turns once every 40 seconds on its own", () => {
    expect(AUTO_TURN_S).toBe(40);
    let s = { angle: 0, speed: AUTO_SPEED };
    for (let i = 0; i < 40 * 60; i++) s = advanceSpin(s, 1 / 60);
    expect(s.angle).toBeCloseTo(Math.PI * 2, 3);
  });
  it("dragging moves the surface with the pointer and remembers the speed", () => {
    const s = dragSpin({ angle: 1, speed: AUTO_SPEED }, 50, 0.05, 100);
    expect(s.angle).toBeCloseTo(1.5, 5); // 50px on a 100px radius is half a radian
    expect(s.speed).toBeGreaterThan(AUTO_SPEED);
    expect(dragSpin({ angle: 0, speed: 0 }, -80, 0.05, 100).angle).toBeLessThan(0); // the other way
  });
  it("a flick is capped, keeps spinning with inertia and eases back to the automatic speed", () => {
    let s = dragSpin({ angle: 0, speed: AUTO_SPEED }, 5000, 0.001, 100);
    expect(s.speed).toBeLessThanOrEqual(MAX_SPEED);
    const fast = s.speed;
    s = advanceSpin(s, 0.5);
    expect(s.speed).toBeLessThan(fast);
    expect(s.speed).toBeGreaterThan(AUTO_SPEED); // still coasting
    for (let i = 0; i < 20 * 60; i++) s = advanceSpin(s, 1 / 60);
    expect(s.speed).toBeCloseTo(AUTO_SPEED, 3);
    expect(EASE_S).toBeGreaterThan(0.5);
  });
});

describe("the aura", () => {
  it("changes with the angle", () => {
    const hues = new Set(Array.from({ length: 12 }, (_, i) => auraFor(i * 0.5, AUTO_SPEED).hue.toFixed(2)));
    expect(hues.size).toBeGreaterThan(6);
    const glows = new Set(Array.from({ length: 12 }, (_, i) => auraFor(i * 0.5, AUTO_SPEED).glow.toFixed(2)));
    expect(glows.size).toBeGreaterThan(4);
    for (let a = 0; a < 7; a += 0.3) {
      const x = auraFor(a, AUTO_SPEED);
      expect(x.hue).toBeGreaterThanOrEqual(0);
      expect(x.hue).toBeLessThanOrEqual(1);
    }
  });
  it("grows and brightens when the globe is spun faster than its automatic speed", () => {
    const calm = auraFor(1, AUTO_SPEED);
    const spun = auraFor(1, MAX_SPEED);
    expect(spun.size).toBeGreaterThan(calm.size + 0.4);
    expect(spun.glow).toBeGreaterThan(calm.glow + 0.3);
    expect(auraFor(1, -MAX_SPEED)).toEqual(spun); // either direction
  });
  it("stays in the green family: the interface green to a pale lime-white, no teal and no orange", () => {
    const phosphor = /--phosphor:\s*(#[0-9a-fA-F]{6})/.exec(css)![1].toLowerCase();
    expect(CHROME.green.toLowerCase()).toBe(phosphor);
    for (const c of [CHROME.green, CHROME.lime]) {
      expect(hue(c)).toBeGreaterThan(75);
      expect(hue(c)).toBeLessThan(150); // teal starts near 160, orange is below 40
    }
  });
});

describe("the shader", () => {
  it("is a WebGL2 full-quad shader with the chrome parts: environment, softboxes, glint with a four-point star, fresnel, land texture, grid, aura and backing", () => {
    expect(VERTEX).toContain("#version 300 es");
    expect(FRAGMENT).toContain("#version 300 es");
    for (const needle of ["environment(", "softbox(", "star", "fres", "uLand", "uAura", "uBacking", "uRot", "reflect(", "rotY(", "grid", "aura", "backing"]) expect(FRAGMENT, needle).toContain(needle);
    for (const u of UNIFORMS) expect(FRAGMENT, u).toContain(`uniform`);
    for (const u of UNIFORMS) expect(FRAGMENT, u).toContain(u);
    expect(FRAGMENT).not.toMatch(/pow\(\s*y/); // no pow() of a value that can be negative
  });
});

// ---------------------------------------------------------------- the component

type Call = [string, ...unknown[]];
let reduced = false;
let mode: "ok" | "none" | "throws" | "badshader" = "ok";
let calls: Call[] = [];
let rotations: number[] = [];
const frames: FrameRequestCallback[] = [];
const cancelled: number[] = [];
let hidden = false;

function fakeGl() {
  return new Proxy(
    {},
    {
      get: (_t, key: string) => {
        if (key === "getShaderParameter" || key === "getProgramParameter") return () => mode === "ok";
        if (key === "getUniformLocation") return (_p: unknown, name: string) => name;
        if (key === "uniform1f") return (name: string, v: number) => void (name === "uRot" && rotations.push(v));
        if (key === "createShader" || key === "createProgram" || key === "createBuffer" || key === "createVertexArray" || key === "createTexture") return () => ({});
        if (/^[A-Z_0-9]+$/.test(key)) return 1;
        return (...a: unknown[]) => void calls.push([key, ...a]);
      },
    },
  );
}

beforeEach(() => {
  reduced = false;
  mode = "ok";
  calls = [];
  rotations = [];
  frames.length = 0;
  cancelled.length = 0;
  hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => void cancelled.push(id));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((type: string) => {
    if (type !== "webgl2") return null;
    if (mode === "none") return null;
    if (mode === "throws") throw new Error("no webgl");
    return fakeGl();
  }) as never);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 400 });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  delete (document as { hidden?: boolean }).hidden;
});

const host = (c: HTMLElement) => c.querySelector('[data-testid="chrome-globe"]') as HTMLElement;
const canvas = (c: HTMLElement) => c.querySelector("canvas") as HTMLCanvasElement;

describe("ChromeGlobe", () => {
  it("the server markup is a still SVG globe and a hidden canvas, identical every time, with no script and no hex colours in the component", () => {
    const a = renderToString(<ChromeGlobe />);
    expect(a).toBe(renderToString(<ChromeGlobe />));
    expect(a).toContain('data-testid="chrome-globe-static"');
    expect(a).toContain("radialGradient");
    expect(a).toContain("opacity-0");
    expect(a).toContain('aria-hidden="true"');
    expect(componentSource).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });
  it("falls back to the still globe when WebGL2 is missing, throws, or a shader fails: no error, the SVG stays visible", () => {
    const errors = vi.spyOn(console, "error");
    for (const m of ["none", "throws", "badshader"] as const) {
      mode = m;
      const { container, unmount } = render(<ChromeGlobe />);
      expect(host(container).dataset.mode, m).toBe("still");
      expect(canvas(container).style.opacity).not.toBe("1");
      expect(container.querySelector('[data-testid="chrome-globe-static"]')).toBeInTheDocument();
      unmount();
    }
    expect(errors).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);
  });
  it("with WebGL2 it takes over after mount: draws, shows the canvas, hides the SVG, and keeps asking for frames", () => {
    const { container } = render(<ChromeGlobe />);
    expect(host(container).dataset.mode).toBe("live");
    expect(canvas(container).style.opacity).toBe("1");
    expect(container.querySelector("svg")!.style.opacity).toBe("0");
    expect(calls.some(([k]) => k === "drawArrays")).toBe(true);
    expect(frames.length).toBe(1);
    act(() => void frames.shift()!(1000));
    act(() => void frames.shift()!(2000));
    expect(frames.length).toBe(1);
    expect(rotations.length).toBeGreaterThan(2);
    expect(rotations[rotations.length - 1]).toBeGreaterThan(rotations[0]); // it turns by itself
  });
  it("caps the pixel ratio at 2", () => {
    vi.stubGlobal("devicePixelRatio", 3);
    const { container } = render(<ChromeGlobe />);
    expect(canvas(container).width).toBe(800); // 400 css pixels x 2, not x 3
    expect(componentSource).toContain("Math.min(window.devicePixelRatio || 1, 2)");
  });
  it("reduced motion: one frame, no loop, no dragging", () => {
    reduced = true;
    const { container } = render(<ChromeGlobe />);
    expect(host(container).dataset.mode).toBe("reduced");
    expect(calls.some(([k]) => k === "drawArrays")).toBe(true);
    expect(frames).toHaveLength(0);
    const before = rotations.length;
    act(() => void canvas(container).dispatchEvent(new PointerEvent("pointerdown", { clientX: 10, bubbles: true })));
    act(() => void canvas(container).dispatchEvent(new PointerEvent("pointermove", { clientX: 200, bubbles: true })));
    expect(rotations.length).toBe(before);
  });
  it("pauses when the tab is hidden and resumes after; skips frames while the page scrolls", () => {
    render(<ChromeGlobe />);
    act(() => void frames.shift()!(1000));
    hidden = true;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(cancelled.length).toBeGreaterThan(0); // the loop was stopped
    frames.length = 0;
    hidden = false;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(frames.length).toBe(1); // and started again
    act(() => void window.dispatchEvent(new Event("scroll")));
    const drawn = rotations.length;
    act(() => void frames.shift()!(3000)); // a frame while scrolling draws nothing
    expect(rotations.length).toBe(drawn);
  });
  it("pauses when it scrolls off screen (an IntersectionObserver drives it)", () => {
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
    render(<ChromeGlobe />);
    expect(frames.length).toBe(1);
    act(() => void cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(cancelled.length).toBeGreaterThan(0);
    frames.length = 0;
    act(() => void cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(frames.length).toBe(1);
  });
  it("dragging spins it: the angle follows the pointer, and letting go keeps coasting", () => {
    const { container } = render(<ChromeGlobe />);
    const c = canvas(container);
    act(() => void frames.shift()!(1000));
    const base = rotations[rotations.length - 1];
    act(() => void c.dispatchEvent(new PointerEvent("pointerdown", { clientX: 100, bubbles: true, pointerId: 1 })));
    expect(c.style.cursor).toBe("grabbing");
    act(() => void c.dispatchEvent(new PointerEvent("pointermove", { clientX: 160, bubbles: true, pointerId: 1 })));
    act(() => void frames.shift()!(1016)); // the next frame draws the new angle
    const dragged = rotations[rotations.length - 1];
    expect(dragged).toBeGreaterThan(base + 0.2); // 60px to the right turns the surface to the right
    act(() => void c.dispatchEvent(new PointerEvent("pointermove", { clientX: 100, bubbles: true, pointerId: 1 })));
    act(() => void frames.shift()!(1032));
    expect(rotations[rotations.length - 1]).toBeLessThan(dragged); // and back again
    act(() => void c.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })));
    expect(c.style.cursor).toBe("grab");
    const after = rotations.length;
    act(() => void frames.shift()!(1500));
    expect(rotations.length).toBeGreaterThan(after); // the loop carries on with inertia
    const coasting = rotations[rotations.length - 1];
    act(() => void c.dispatchEvent(new PointerEvent("pointermove", { clientX: 300, bubbles: true, pointerId: 1 }))); // not dragging any more: ignored
    act(() => void frames.shift()!(1516));
    expect(rotations[rotations.length - 1] - coasting).toBeLessThan(0.5); // only the slow automatic turn, not a 200px jump
  });
  it("drags only sideways, so a vertical swipe still scrolls the page on a phone", () => {
    expect(componentSource).toContain("touch-action:pan-y");
  });
  it("a lost context quietly goes back to the still globe", () => {
    const { container } = render(<ChromeGlobe />);
    act(() => void canvas(container).dispatchEvent(new Event("webglcontextlost", { cancelable: true })));
    expect(host(container).dataset.mode).toBe("still");
    expect(canvas(container).style.opacity).toBe("0");
    expect(container.querySelector("svg")!.style.opacity).toBe("");
    expect(cancelled.length).toBeGreaterThan(0);
  });
  it("never calls loseContext() and frees what it made when it unmounts", () => {
    expect(componentSource.replace(/\/\/.*$/gm, "")).not.toMatch(/\.loseContext\(\)/);
    const { unmount } = render(<ChromeGlobe />);
    unmount();
    const names = calls.map(([k]) => k);
    for (const k of ["deleteTexture", "deleteBuffer", "deleteVertexArray", "deleteProgram"]) expect(names).toContain(k);
    expect(names).not.toContain("getExtension");
  });
});
