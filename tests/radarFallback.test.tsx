// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RadarScope } from "@/components/landing/RadarScope";
import { hasWebGL2, resetWebGL2CheckForTests } from "@/components/webgl";

// The vendor radar draws with WebGL; this stand-in lets a test make it report a failure, or throw.
const ctl = vi.hoisted(() => ({ fail: null as null | ((reason: "context" | "shader" | "lost") => void), throwOnRender: false }));
vi.mock("@/components/Radar", async () => {
  const React = await import("react");
  return {
    default: function RadarStandIn(props: { onFailure?: (r: "context" | "shader" | "lost") => void }) {
      if (ctl.throwOnRender) throw new Error("boom");
      ctl.fail = props.onFailure ?? null;
      return React.createElement("canvas", { "data-testid": "radar-canvas" });
    },
  };
});

let reduced = false;
let errors: ReturnType<typeof vi.spyOn>;
let warnings: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetWebGL2CheckForTests();
  reduced = false;
  ctl.fail = null;
  ctl.throwOnRender = false;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind === "webgl2" ? {} : null)) as never);
  errors = vi.spyOn(console, "error");
  warnings = vi.spyOn(console, "warn");
});
afterEach(() => vi.restoreAllMocks());

const clean = () => {
  expect(errors).not.toHaveBeenCalled();
  expect(warnings).not.toHaveBeenCalled();
};

describe("the radar always shows something", () => {
  it("shows the WebGL radar when it can", () => {
    render(<RadarScope />);
    expect(screen.getByTestId("radar-canvas")).toBeInTheDocument();
    expect(screen.queryByTestId("radar-fallback")).not.toBeInTheDocument();
    clean();
  });

  it("falls back to the SVG radar when context creation fails", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<RadarScope />);
    expect(screen.getByTestId("radar-fallback")).toBeInTheDocument();
    expect(screen.queryByTestId("radar-canvas")).not.toBeInTheDocument();
    clean();
  });

  it("falls back when the radar reports it cannot draw (no context, a shader Safari rejects)", () => {
    for (const reason of ["context", "shader"] as const) {
      const view = render(<RadarScope />);
      act(() => ctl.fail?.(reason));
      expect(screen.getByTestId("radar-fallback")).toBeInTheDocument();
      view.unmount();
    }
    clean();
  });

  it("falls back when the WebGL context is lost", () => {
    render(<RadarScope />);
    expect(screen.getByTestId("radar-canvas")).toBeInTheDocument();
    act(() => ctl.fail?.("lost"));
    expect(screen.queryByTestId("radar-canvas")).not.toBeInTheDocument();
    expect(screen.getByTestId("radar-fallback")).not.toHaveAttribute("data-still"); // motion allowed: the gentle CSS sweep
    clean();
  });

  it("falls back under reduced motion, and the SVG radar is still", () => {
    reduced = true;
    render(<RadarScope />);
    expect(screen.getByTestId("radar-fallback")).toHaveAttribute("data-still");
    expect(screen.queryByTestId("radar-canvas")).not.toBeInTheDocument();
    expect(document.querySelector(".radar-sweep")).toBeNull();
    clean();
  });

  it("falls back if the vendor radar throws while rendering", () => {
    errors.mockImplementation(() => {}); // React itself reports a caught render error; the page still shows the radar
    ctl.throwOnRender = true;
    render(<RadarScope />);
    expect(screen.getByTestId("radar-fallback")).toBeInTheDocument();
  });

  it("the SVG radar has rings, a crosshair, ticks and one sweep line, in the grey and green tokens", () => {
    reduced = true;
    render(<RadarScope />);
    const fallback = screen.getByTestId("radar-fallback");
    expect(fallback.querySelectorAll("circle").length).toBeGreaterThanOrEqual(5);
    expect(fallback.querySelectorAll("line").length).toBeGreaterThan(70);
    const source = readFileSync("src/components/landing/RadarFallback.tsx", "utf8");
    expect(source).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(source).toMatch(/var\(--phosphor\)/);
    expect(source).toMatch(/var\(--line-strong\)/);
  });

  it("renders the same HTML on the server and in the browser: every computed coordinate is rounded (no hydration mismatch)", () => {
    reduced = true;
    render(<RadarScope />);
    const lines = Array.from(screen.getByTestId("radar-fallback").querySelectorAll("line"));
    for (const line of lines) {
      for (const attr of ["x1", "y1", "x2", "y2"]) {
        const value = line.getAttribute(attr) ?? "";
        expect(value, `${attr}=${value}`).toMatch(/^-?\d+(\.\d{1,2})?$/);
      }
    }
    expect(readFileSync("src/components/landing/RadarFallback.tsx", "utf8")).not.toMatch(/\{100 [+-] Math\.(sin|cos)/);
  });

  it("the box has a size of its own on a 360px layout: full width, square, with a minimum height (never zero)", () => {
    render(<RadarScope />);
    const box = screen.getByTestId("radar-scope");
    expect(box.className).toMatch(/\baspect-square\b/);
    expect(box.className).toMatch(/\bmin-h-60\b/);
    expect(box.className).toMatch(/\bw-full\b/);
    expect(readFileSync("src/components/landing/HowItWorks.tsx", "utf8")).toContain("<RadarScope />");
  });

  it("the CSS sweep is transform only, 6 seconds a turn, paused off screen and removed under reduced motion", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const util = /@utility radar-sweep \{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(util).toContain("animation: radar-sweep 6s linear infinite");
    expect(util).toMatch(/\[data-offscreen\] & \{\s*animation-play-state: paused;/);
    expect(util).toMatch(/prefers-reduced-motion: reduce[\s\S]*?animation: none/);
    expect(/@keyframes radar-sweep \{\s*to \{\s*transform: rotate\(360deg\);\s*\}\s*\}/.test(css)).toBe(true);
  });
});

describe("the WebGL check and the vendor radar's failure reporting", () => {
  it("checks WebGL2 once per page and releases the throwaway context (iOS allows only a few)", () => {
    const lose = vi.fn();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ isContextLost: () => false, getExtension: () => ({ loseContext: lose }) })) as never);
    expect(hasWebGL2()).toBe(true);
    expect(hasWebGL2()).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(lose).toHaveBeenCalledTimes(1);
  });

  it("the vendor radar reports no context, a failed shader and a lost context, silently, and survives a broken half-float target", () => {
    const radar = readFileSync("src/components/Radar.tsx", "utf8");
    expect(radar).toMatch(/failRef\.current\?\.\('context'\)/);
    expect(radar).toMatch(/failRef\.current\?\.\('shader'\)/);
    expect(radar).toMatch(/failRef\.current\?\.\('lost'\)/);
    expect(radar).toMatch(/addEventListener\('webglcontextlost', onLost\)/);
    expect(radar).toMatch(/checkFramebufferStatus\(gl\.FRAMEBUFFER\) !== gl\.FRAMEBUFFER_COMPLETE/);
    expect(radar).not.toMatch(/console\.(error|warn|log)/);
  });
});
