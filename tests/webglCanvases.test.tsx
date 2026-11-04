// @vitest-environment jsdom
import "./helpers/dom";
import { existsSync, readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackgroundDither } from "@/components/BackgroundDither";
import { resetWebGL2CheckForTests } from "@/components/webgl";

// The canvases draw with WebGL; here they are stand-ins that record how they were mounted and told to pause.
const seen = vi.hoisted(() => ({ dither: [] as Record<string, unknown>[], ditherMounts: 0 }));
vi.mock("@/components/Dither", async () => {
  const React = await import("react");
  return {
    default: function DitherStandIn(props: Record<string, unknown>) {
      seen.dither.push(props);
      React.useEffect(() => {
        seen.ditherMounts += 1;
      }, []);
      return React.createElement("canvas", { "data-testid": "dither" });
    },
  };
});

let reduced = false;
let narrow = false;
let fine = true;
const mq = new Set<() => void>();
type Io = { cb: IntersectionObserverCallback; el: Element };
let observers: Io[] = [];

beforeEach(() => {
  resetWebGL2CheckForTests();
  reduced = false;
  narrow = false;
  fine = true;
  seen.dither = [];
  seen.ditherMounts = 0;
  observers = [];
  mq.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: (reduced && query.includes("reduce")) || (narrow && query.includes("max-width")) || (fine && query.includes("pointer: fine")),
    addEventListener: (_: string, fn: () => void) => mq.add(fn),
    removeEventListener: (_: string, fn: () => void) => mq.delete(fn),
  }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
      }
      observe(el: Element) {
        observers.push({ cb: this.cb, el });
      }
      disconnect() {}
      unobserve() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind === "webgl2" ? {} : null)) as never);
});
afterEach(() => vi.restoreAllMocks());

/** Tell the observer(s) on this element how much of it is on screen. */
function show(testId: string, width: number, height: number) {
  const el = screen.getByTestId(testId);
  act(() => {
    for (const o of observers.filter((x) => x.el === el)) {
      o.cb([{ isIntersecting: width * height > 0, intersectionRect: { width, height } } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  });
}
const last = (list: Record<string, unknown>[]) => list[list.length - 1];

describe("the background is the only WebGL animation on the page", () => {
  it("at the top it runs at full speed (30 frames a second on phones), is never throttled for another canvas and is not frozen", () => {
    render(<BackgroundDither />);
    show("background-dither", 1280, 700);
    expect(last(seen.dither).maxFps).toBeUndefined();
    expect(last(seen.dither).disableAnimation).toBe(false);
  });

  it("the old radar priority is gone: no shared canvas-turn hook and no yield rate", () => {
    expect(existsSync("src/components/useCanvasTurn.ts")).toBe(false);
    expect(existsSync("src/components/Radar.tsx")).toBe(false);
    expect(readFileSync("src/components/BackgroundDither.tsx", "utf8")).not.toMatch(/useCanvasTurn|YIELD_FPS|radar/i);
  });

  it("under reduced motion the hero is one still frame", () => {
    reduced = true;
    render(<BackgroundDither />);
    expect(last(seen.dither).disableAnimation).toBe(false);
  });
});

describe("the full-page Dither background", () => {
  it("uses the owner's props with our colours: --dither-wave on the page black", () => {
    render(<BackgroundDither />);
    expect(last(seen.dither)).toMatchObject({
      waveColor: "#9cae86",
      backgroundColor: "#070707",
      ditherMode: "bayer",
      colorNum: 4,
      pixelSize: 2,
      waveSpeed: 0.05,
      waveFrequency: 3,
      waveAmplitude: 0.3,
      mouseEffect: "erase",
      mouseRadius: 0.3,
      scale: 0.75,
      enableMouseInteraction: true,
      dpr: 1.5,
    });
  });

  it("is one fixed, viewport-sized layer behind everything, hidden from screen readers, that never captures the pointer", () => {
    render(<BackgroundDither />);
    const el = screen.getByTestId("background-dither");
    expect(el).toHaveAttribute("aria-hidden", "true");
    for (const c of ["fixed", "inset-0", "-z-20", "pointer-events-none"]) expect(el.className.split(" ")).toContain(c);
    expect(readFileSync("src/components/Dither.tsx", "utf8")).toMatch(/window\.addEventListener\('pointermove'/); // erase listens on window
  });

  it("phones: pixel size 3, pixel ratio 1, at most 30 frames a second, and no erase effect on touch", () => {
    narrow = true;
    fine = false;
    render(<BackgroundDither />);
    show("background-dither", 360, 700); // it has the turn (the radar is off screen): 30 frames a second
    expect(last(seen.dither)).toMatchObject({ pixelSize: 3, dpr: 1, maxFps: 30, enableMouseInteraction: false });
  });

  it("reduced motion: one still frame (re-mounted when the setting changes), no intro and no mouse effect", () => {
    render(<BackgroundDither />);
    expect(seen.ditherMounts).toBe(1);
    act(() => {
      reduced = true;
      mq.forEach((fn) => fn());
    });
    expect(screen.getByTestId("background-dither")).toHaveAttribute("data-motion", "still");
    expect(seen.ditherMounts).toBe(2);
    expect(last(seen.dither)).toMatchObject({ intro: false, enableMouseInteraction: false, disableAnimation: false });
  });

  it("shows the static CSS dither when WebGL2 cannot be created", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<BackgroundDither />);
    expect(screen.queryByTestId("dither")).not.toBeInTheDocument();
    expect(screen.getByTestId("background-dither-fallback").className).toContain("bg-dither-fallback");
  });

  it("switches to the static CSS dither when the canvas reports a failure (shader or lost context)", () => {
    render(<BackgroundDither />);
    expect(screen.getByTestId("dither")).toBeInTheDocument();
    act(() => (last(seen.dither).onFailure as (r: string) => void)("lost"));
    expect(screen.queryByTestId("dither")).not.toBeInTheDocument();
    expect(screen.getByTestId("background-dither-fallback")).toBeInTheDocument();
  });

  it("the static fallback is a 4x4 Bayer tile of 2px pixels in --dither-wave, pixelated, at --bg-strength", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const util = /@utility bg-dither-fallback \{([\s\S]*?)\n\}/.exec(css)![1];
    const svg = decodeURIComponent(/url\("data:image\/svg\+xml,([^"]*)"\)/.exec(util)![1]);
    expect(svg).toContain("width='8' height='8'");
    expect(svg).toContain("fill='#9cae86'");
    expect(util).toContain("image-rendering: pixelated");
    expect(util).toContain("opacity: var(--bg-strength)");
    expect(util).not.toMatch(/animation|mix-blend-mode|backdrop-filter/);
  });
});

describe("the vendor files", () => {
  it("the Dither vendor file still pauses when hidden or off screen, has a disableAnimation freeze, and never loses the context", () => {
    const source = readFileSync("src/components/Dither.tsx", "utf8");
    for (const needle of ["visibilitychange", "document.hidden", "IntersectionObserver", "cancelAnimationFrame", "(prefers-reduced-motion: reduce)", "disableAnimation"]) {
      expect(source, needle).toContain(needle);
    }
    expect(source).not.toMatch(/\.loseContext\(\)/);
  });
});
