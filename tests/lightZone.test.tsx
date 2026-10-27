// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlassBubbles } from "@/components/landing/GlassBubbles";
import { RadarScope } from "@/components/landing/RadarScope";
import { GradientBackdrop } from "@/components/GradientBackdrop";

// The canvases draw with WebGL; here they are stand-ins that record how they were mounted and told to pause.
const seen = vi.hoisted(() => ({ radar: [] as Record<string, unknown>[], ascii: [] as Record<string, unknown>[], radarMounts: 0 }));
vi.mock("@/components/Radar", async () => {
  const React = await import("react");
  return {
    default: function Radar(props: Record<string, unknown>) {
      seen.radar.push(props);
      React.useEffect(() => {
        seen.radarMounts += 1;
      }, []);
      return React.createElement("canvas", { "data-testid": "radar-canvas" });
    },
  };
});
vi.mock("@/components/GradientASCII", async () => {
  const React = await import("react");
  return {
    default: function Ascii(props: Record<string, unknown>) {
      seen.ascii.push(props);
      return React.createElement("canvas", { "data-testid": "ascii" });
    },
  };
});

let reduced = false;
const mq = new Set<() => void>();
type Io = { cb: IntersectionObserverCallback; el: Element };
let observers: Io[] = [];

beforeEach(() => {
  reduced = false;
  seen.radar = [];
  seen.ascii = [];
  seen.radarMounts = 0;
  observers = [];
  mq.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("reduce"),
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

describe("one WebGL canvas animates at a time", () => {
  it("the one with the most area on screen runs, the other holds a still frame, and it swaps when the user scrolls", () => {
    render(
      <>
        <GradientBackdrop />
        <RadarScope />
      </>,
    );
    show("gradient-backdrop", 1280, 600);
    show("radar-scope", 0, 0);
    expect(last(seen.ascii).paused).toBe(false);
    expect(last(seen.radar).paused).toBe(true);

    show("gradient-backdrop", 0, 0);
    show("radar-scope", 500, 500);
    expect(last(seen.ascii).paused).toBe(true);
    expect(last(seen.radar).paused).toBe(false);

    // the hero scrolls back until 1280 x 200 (256000) shows, a little more than the radar's 500 x 500 (250000)
    show("gradient-backdrop", 1280, 200);
    expect(last(seen.ascii).paused).toBe(false);
    expect(last(seen.radar).paused).toBe(true);
  });

  it("never has both canvases unpaused at once", () => {
    render(
      <>
        <GradientBackdrop />
        <RadarScope />
      </>,
    );
    for (const [a, b] of [[1000, 0], [0, 400], [900, 900], [10, 20], [0, 0]] as const) {
      show("gradient-backdrop", a, 1);
      show("radar-scope", b, 1);
      expect(Number(last(seen.ascii).paused === false) + Number(last(seen.radar).paused === false)).toBeLessThanOrEqual(1);
    }
  });

  it("under reduced motion both are a single still frame and neither is held paused", () => {
    reduced = true;
    render(
      <>
        <GradientBackdrop />
        <RadarScope />
      </>,
    );
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("data-motion", "still");
    expect(last(seen.radar).paused).toBe(false);
    expect(last(seen.radar).intro).toBe(false);
  });
});

describe("Gradient ASCII backdrop props (the owner's, exactly)", () => {
  it("passes every prop from DESIGN.md 9.7", () => {
    render(<GradientBackdrop />);
    const p = last(seen.ascii);
    expect(p).toMatchObject({
      colors: ["#84a5db", "#f6f8ff", "#a5d8ff", "#94a3b8"],
      shape: "horizon",
      characters: " =+xX0S8#@",
      cellSize: 18,
      density: 0.8,
      glyphOpacity: 0.85,
      glow: 0.2,
      depthOfField: 0,
      flicker: 0.2,
      softness: 0.5,
      scale: 1,
      flow: 0.5,
      speed: 1,
      gradientOpacity: 0.9,
      grain: 0.08,
      variation: 0,
      mouseInteraction: true,
      scrambleRadius: 0.1,
      clickEffect: "wave",
      lightMode: false,
    });
  });

  it("is a decoration on the sky gradient, with no pointer events", () => {
    render(<GradientBackdrop />);
    const el = screen.getByTestId("gradient-backdrop");
    expect(el.className).toContain("y2k-sky");
    expect(el.className).toContain("pointer-events-none");
  });
});

describe("RadarScope", () => {
  it("is decoration, one contact per nation, mouse interaction on, colour --ice", () => {
    render(<RadarScope />);
    const p = last(seen.radar);
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("aria-hidden", "true");
    expect(p).toMatchObject({ targets: 10, mouseInteraction: true, color: "#8fd3ff" });
    expect(["sweep", "pulse"]).toContain(p.mode);
  });

  it("re-mounts as a single still frame when reduced motion is switched on while the page is open", () => {
    render(<RadarScope />);
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("data-motion", "animated");
    expect(seen.radarMounts).toBe(1);
    act(() => {
      reduced = true;
      mq.forEach((fn) => fn());
    });
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("data-motion", "still");
    expect(seen.radarMounts).toBe(2);
  });

  it("draws nothing (the dark panel stays flat) without WebGL2", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<RadarScope />);
    expect(screen.queryByTestId("radar-canvas")).not.toBeInTheDocument();
  });

  it("the vendor file still pauses when hidden or off screen, and never loses the WebGL context on cleanup", () => {
    const source = readFileSync("src/components/Radar.tsx", "utf8");
    for (const needle of ["visibilitychange", "document.hidden", "IntersectionObserver", "cancelAnimationFrame", "(prefers-reduced-motion: reduce)"]) {
      expect(source, needle).toContain(needle);
    }
    expect(source).not.toMatch(/\.loseContext\(\)/);
  });

  it("the Gradient ASCII file has a paused input that still draws one frame first", () => {
    const source = readFileSync("src/components/GradientASCII.tsx", "utf8");
    expect(source).toContain("paused");
    expect(source).toContain("heldFrame");
  });
});

describe("GlassBubbles", () => {
  it("is decoration only, with several bubbles, and 4 of them hidden on phones", () => {
    render(<GlassBubbles />);
    expect(screen.getByTestId("glass-bubbles")).toHaveAttribute("aria-hidden", "true");
    const bubbles = screen.getAllByTestId("bubble");
    expect(bubbles.length).toBeGreaterThanOrEqual(6);
    expect(bubbles.filter((b) => !b.className.includes("hidden")).length).toBe(4);
  });

  it("uses no backdrop-filter and no WebGL (phone cost)", () => {
    const code = readFileSync("src/components/landing/GlassBubbles.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(/backdrop|webgl|<canvas/i);
  });

  it("parallax adds no listeners under reduced motion, and removes them when it unmounts", () => {
    const add = vi.spyOn(window, "addEventListener");
    reduced = true;
    const { unmount } = render(<GlassBubbles />);
    expect(add.mock.calls.filter(([t]) => t === "scroll" || t === "pointermove")).toHaveLength(0);
    unmount();

    reduced = false;
    add.mockClear();
    const remove = vi.spyOn(window, "removeEventListener");
    const again = render(<GlassBubbles />);
    expect(add.mock.calls.some(([t]) => t === "scroll")).toBe(true);
    again.unmount();
    expect(remove.mock.calls.some(([t]) => t === "scroll")).toBe(true);
  });

  it("drift and parallax use transform only", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const drift = /@keyframes y2k-drift\s*\{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(drift.replace(/transform: translate3d\([^)]*\);/g, "").replace(/[\s{}%\d,]/g, "")).toBe("");
  });
});
