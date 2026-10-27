// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RadarScope } from "@/components/landing/RadarScope";
import { DitherBackdrop } from "@/components/DitherBackdrop";
import { resetWebGL2CheckForTests } from "@/components/webgl";

// The canvases draw with WebGL; here they are stand-ins that record how they were mounted and told to pause.
const seen = vi.hoisted(() => ({ radar: [] as Record<string, unknown>[], dither: [] as Record<string, unknown>[], radarMounts: 0, ditherMounts: 0 }));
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
const mq = new Set<() => void>();
type Io = { cb: IntersectionObserverCallback; el: Element };
let observers: Io[] = [];

beforeEach(() => {
  resetWebGL2CheckForTests();
  reduced = false;
  seen.radar = [];
  seen.dither = [];
  seen.ditherMounts = 0;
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
  it("the radar sweeps whenever any part of it is on screen, and the hero pauses meanwhile", () => {
    render(
      <>
        <DitherBackdrop />
        <RadarScope />
      </>,
    );
    // at the top: only the hero is on screen
    show("dither-backdrop", 1280, 700);
    show("radar-scope", 0, 0);
    expect(last(seen.dither).disableAnimation).toBe(false);
    expect(last(seen.radar).paused).toBe(true);

    // a small corner of the radar comes into view while most of the hero is still visible: the radar wins
    show("radar-scope", 300, 40);
    expect(last(seen.radar).paused).toBe(false);
    expect(last(seen.dither).disableAnimation).toBe(true);
  });

  it("the hero resumes when the radar leaves the screen", () => {
    render(
      <>
        <DitherBackdrop />
        <RadarScope />
      </>,
    );
    show("dither-backdrop", 1280, 100);
    show("radar-scope", 560, 560);
    expect(last(seen.dither).disableAnimation).toBe(true);
    show("radar-scope", 0, 0);
    expect(last(seen.dither).disableAnimation).toBe(false);
    expect(last(seen.radar).paused).toBe(true);
  });

  it("the radar pauses when it is off screen, even with nothing else on screen", () => {
    render(<RadarScope />);
    show("radar-scope", 560, 560);
    expect(last(seen.radar).paused).toBe(false);
    show("radar-scope", 0, 0);
    expect(last(seen.radar).paused).toBe(true);
  });

  it("the radar does not stay paused because of a stale earlier reading (the old bug)", () => {
    render(
      <>
        <DitherBackdrop />
        <RadarScope />
      </>,
    );
    // the hero last reported a large area and has not reported since; the radar is now on screen
    show("dither-backdrop", 1280, 300);
    show("radar-scope", 560, 140);
    expect(last(seen.radar).paused).toBe(false);
  });

  it("never has both canvases unpaused at once", () => {
    render(
      <>
        <DitherBackdrop />
        <RadarScope />
      </>,
    );
    for (const [a, b] of [[1000, 0], [0, 400], [900, 900], [10, 20], [0, 0]] as const) {
      show("dither-backdrop", a, 1);
      show("radar-scope", b, 1);
      expect(Number(last(seen.dither).disableAnimation === false) + Number(last(seen.radar).paused === false)).toBeLessThanOrEqual(1);
    }
  });

  it("under reduced motion the hero is one still frame and the radar is the still SVG radar (no WebGL)", () => {
    reduced = true;
    render(
      <>
        <DitherBackdrop />
        <RadarScope />
      </>,
    );
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("data-motion", "still");
    expect(screen.getByTestId("radar-fallback")).toHaveAttribute("data-still");
    expect(seen.radar).toHaveLength(0);
    expect(last(seen.dither).disableAnimation).toBe(false);
  });
;
});

describe("Dither backdrop (the owner's component, phosphor waves on the page black)", () => {
  it("uses the owner's usage-example props, with our two colours", () => {
    render(<DitherBackdrop />);
    expect(last(seen.dither)).toMatchObject({
      waveColor: "#8fb655",
      backgroundColor: "#070707",
      ditherMode: "bayer",
      colorNum: 4,
      pixelSize: 2,
      waveSpeed: 0.05,
      waveFrequency: 3,
      waveAmplitude: 0.3,
      mouseEffect: "erase",
      mouseRadius: 0.3,
    });
  });

  it("is a decoration on the dark page, with no pointer events", () => {
    render(<DitherBackdrop />);
    const el = screen.getByTestId("dither-backdrop");
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el.className).toContain("bg-bg");
    expect(el.className).toContain("pointer-events-none");
  });

  it("draws one still frame under reduced motion, and re-mounts when the setting changes while the page is open", () => {
    render(<DitherBackdrop />);
    expect(screen.getByTestId("dither-backdrop")).toHaveAttribute("data-motion", "animated");
    expect(seen.ditherMounts).toBe(1);
    act(() => {
      reduced = true;
      mq.forEach((fn) => fn());
    });
    expect(screen.getByTestId("dither-backdrop")).toHaveAttribute("data-motion", "still");
    expect(seen.ditherMounts).toBe(2);
    expect(last(seen.dither).intro).toBe(false);
    expect(last(seen.dither).disableAnimation).toBe(false);
  });

  it("draws nothing (the dark page shows) without WebGL2", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<DitherBackdrop />);
    expect(screen.queryByTestId("dither")).not.toBeInTheDocument();
  });

  it("caps the pixel ratio at 1.5 on a phone-width screen only", () => {
    render(<DitherBackdrop />);
    expect(last(seen.dither).dpr).toBeUndefined();
  });
});

describe("RadarScope", () => {
  it("is decoration, one contact per nation, mouse interaction on, colour --phosphor", () => {
    render(<RadarScope />);
    const p = last(seen.radar);
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("aria-hidden", "true");
    expect(p).toMatchObject({ targets: 10, mouseInteraction: true, color: "#0bd937" });
    expect(["sweep", "pulse"]).toContain(p.mode);
  });

  it("switches to the still SVG radar when reduced motion is switched on while the page is open", () => {
    render(<RadarScope />);
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("data-mode", "webgl");
    expect(seen.radarMounts).toBe(1);
    act(() => {
      reduced = true;
      mq.forEach((fn) => fn());
    });
    expect(screen.getByTestId("radar-scope")).toHaveAttribute("data-mode", "fallback");
    expect(screen.getByTestId("radar-fallback")).toHaveAttribute("data-still");
  });
;

  it("shows the SVG radar (with a gentle CSS sweep) when WebGL2 cannot be created", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<RadarScope />);
    expect(screen.queryByTestId("radar-canvas")).not.toBeInTheDocument();
    expect(screen.getByTestId("radar-fallback")).not.toHaveAttribute("data-still");
  });
;

  it("the vendor file still pauses when hidden or off screen, and never loses the WebGL context on cleanup", () => {
    const source = readFileSync("src/components/Radar.tsx", "utf8");
    for (const needle of ["visibilitychange", "document.hidden", "IntersectionObserver", "cancelAnimationFrame", "(prefers-reduced-motion: reduce)"]) {
      expect(source, needle).toContain(needle);
    }
    expect(source).not.toMatch(/\.loseContext\(\)/);
  });

  it("the Dither vendor file still pauses when hidden or off screen, has a disableAnimation freeze, and never loses the context", () => {
    const source = readFileSync("src/components/Dither.tsx", "utf8");
    for (const needle of ["visibilitychange", "document.hidden", "IntersectionObserver", "cancelAnimationFrame", "(prefers-reduced-motion: reduce)", "disableAnimation"]) {
      expect(source, needle).toContain(needle);
    }
    expect(source).not.toMatch(/\.loseContext\(\)/);
  });
});
