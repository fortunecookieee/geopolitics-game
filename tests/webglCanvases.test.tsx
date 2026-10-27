// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RadarScope } from "@/components/landing/RadarScope";
import { BackgroundDither } from "@/components/BackgroundDither";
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
  seen.radar = [];
  seen.dither = [];
  seen.ditherMounts = 0;
  seen.radarMounts = 0;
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

describe("one heavy animation at a time: the radar has priority, the background yields by slowing, never by stopping", () => {
  // the background's frame rate: undefined = full speed (30 on phones); 15 = yielding to the radar
  const bgFps = () => last(seen.dither).maxFps;

  it("at the top only the background is on screen: it runs at full speed", () => {
    render(
      <>
        <BackgroundDither />
        <RadarScope />
      </>,
    );
    show("background-dither", 1280, 700);
    show("radar-scope", 0, 0);
    expect(bgFps()).toBeUndefined();
    expect(last(seen.dither).disableAnimation).toBe(false);
    expect(last(seen.radar).paused).toBe(true);
  });

  it("the radar sweeps whenever any part of it is on screen, and the background slows to 15 frames a second meanwhile (it never freezes)", () => {
    render(
      <>
        <BackgroundDither />
        <RadarScope />
      </>,
    );
    show("background-dither", 1280, 700);
    show("radar-scope", 300, 40); // a small corner of the radar comes into view: the radar wins
    expect(last(seen.radar).paused).toBe(false);
    expect(bgFps()).toBe(15);
    expect(last(seen.dither).disableAnimation).toBe(false); // the background keeps moving
  });

  it("a large screen shows the radar from the first moment: the background still moves (the bug: it used to freeze)", () => {
    render(
      <>
        <BackgroundDither />
        <RadarScope />
      </>,
    );
    show("background-dither", 2000, 1150);
    show("radar-scope", 560, 560);
    expect(last(seen.dither).disableAnimation).toBe(false);
    expect(last(seen.dither).maxFps).toBe(15);
    // and it is never given the freeze flag in any combination of what is on screen
    for (const [a, b] of [[1000, 0], [0, 400], [900, 900], [10, 20], [0, 0]] as const) {
      show("background-dither", a, 1);
      show("radar-scope", b, 1);
      expect(last(seen.dither).disableAnimation).toBe(false);
    }
  });

  it("the background speeds back up when the radar leaves the screen", () => {
    render(
      <>
        <BackgroundDither />
        <RadarScope />
      </>,
    );
    show("background-dither", 1280, 100);
    show("radar-scope", 560, 560);
    expect(bgFps()).toBe(15);
    show("radar-scope", 0, 0);
    expect(bgFps()).toBeUndefined();
    expect(last(seen.radar).paused).toBe(true);
  });

  it("on a phone the yielding background is still capped to 15 and the running one to 30", () => {
    narrow = true;
    render(
      <>
        <BackgroundDither />
        <RadarScope />
      </>,
    );
    show("background-dither", 360, 700);
    show("radar-scope", 0, 0);
    expect(bgFps()).toBe(30);
    show("radar-scope", 300, 300);
    expect(bgFps()).toBe(15);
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
        <BackgroundDither />
        <RadarScope />
      </>,
    );
    // the hero last reported a large area and has not reported since; the radar is now on screen
    show("background-dither", 1280, 300);
    show("radar-scope", 560, 140);
    expect(last(seen.radar).paused).toBe(false);
  });

  it("never runs both canvases at full speed at once", () => {
    render(
      <>
        <BackgroundDither />
        <RadarScope />
      </>,
    );
    for (const [a, b] of [[1000, 0], [0, 400], [900, 900], [10, 20], [0, 0]] as const) {
      show("background-dither", a, 1);
      show("radar-scope", b, 1);
      const bgFull = last(seen.dither).maxFps === undefined || last(seen.dither).maxFps === 30;
      const radarRuns = last(seen.radar).paused === false;
      expect(bgFull && radarRuns).toBe(false);
    }
  });

  it("under reduced motion the hero is one still frame and the radar is the still SVG radar (no WebGL)", () => {
    reduced = true;
    render(
      <>
        <BackgroundDither />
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
