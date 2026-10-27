// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real component draws with WebGL; here it is a stand-in that counts how often it is mounted.
const mounts = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/GradientASCII", async () => {
  const React = await import("react");
  return {
    default: function Stand_In() {
      React.useEffect(() => {
        mounts.count += 1;
      }, []);
      return React.createElement("canvas", { "data-testid": "ascii" });
    },
  };
});

import { GradientBackdrop } from "@/components/GradientBackdrop";

let reduced = false;
const listeners = new Set<() => void>();

beforeEach(() => {
  mounts.count = 0;
  reduced = false;
  listeners.clear();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("reduce"),
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => (kind === "webgl2" ? {} : null)) as never);
});
afterEach(() => vi.restoreAllMocks());

describe("GradientBackdrop", () => {
  it("is decoration only: hidden from screen readers, no pointer events", () => {
    render(<GradientBackdrop />);
    const el = screen.getByTestId("gradient-backdrop");
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el.className).toContain("pointer-events-none");
  });

  it("animates by default and draws one still frame under reduced motion", () => {
    reduced = true;
    render(<GradientBackdrop />);
    expect(screen.getByTestId("gradient-backdrop")).toHaveAttribute("data-motion", "still");
  });

  it("re-mounts the effect when the reduced-motion setting changes while the page is open", () => {
    render(<GradientBackdrop />);
    expect(screen.getByTestId("gradient-backdrop")).toHaveAttribute("data-motion", "animated");
    expect(mounts.count).toBe(1);
    act(() => {
      reduced = true;
      listeners.forEach((fn) => fn());
    });
    expect(screen.getByTestId("gradient-backdrop")).toHaveAttribute("data-motion", "still");
    expect(mounts.count).toBe(2);
  });

  it("draws nothing (a flat background) when WebGL2 is not available", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<GradientBackdrop />);
    expect(screen.queryByTestId("ascii")).not.toBeInTheDocument();
    expect(screen.getByTestId("gradient-backdrop")).toBeInTheDocument();
  });
});

describe("the React Bits file we rely on (guards against a bad update)", () => {
  const source = readFileSync("src/components/GradientASCII.tsx", "utf8");
  it("still pauses when the page is hidden or off screen, and still honours reduced motion", () => {
    expect(source).toContain("visibilitychange");
    expect(source).toContain("document.hidden");
    expect(source).toContain("IntersectionObserver");
    expect(source).toContain("cancelAnimationFrame");
    expect(source).toContain("(prefers-reduced-motion: reduce)");
  });
});
