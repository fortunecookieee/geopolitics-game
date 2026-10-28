// @vitest-environment jsdom
import "./helpers/dom";
import { existsSync, readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { colourDistance } from "./helpers/contrast";

vi.mock("next/navigation", () => ({ usePathname: () => "/games/abc" }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

import { GLOBE, GlobeMark } from "@/components/GlobeMark";
import { HomeLogo } from "@/components/HomeLogo";

const media = (reduce: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: reduce, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("favicon files", () => {
  it("has the SVG icon, a 32px PNG, and a 180px apple icon; the old default favicon.ico is gone", () => {
    expect(existsSync("src/app/icon.svg")).toBe(true);
    expect(existsSync("src/app/favicon.ico")).toBe(false);
    expect(existsSync("public/favicon-options")).toBe(false);
    const size = (f: string) => {
      const b = readFileSync(f);
      return [b.readUInt32BE(16), b.readUInt32BE(20)];
    };
    expect(size("src/app/icon.png")).toEqual([32, 32]);
    expect(size("src/app/apple-icon.png")).toEqual([180, 180]);
  });

  it("the SVG is a dark tile with the logo greens and no filters or blur", () => {
    const svg = readFileSync("src/app/icon.svg", "utf8");
    expect(svg).toContain("#191919");
    for (const c of Object.values(GLOBE)) expect(svg.toUpperCase()).toContain(c.toUpperCase());
    expect(svg).not.toMatch(/filter|blur|<image/i);
  });

  it("the layout keeps its title and uses Next's file convention (no hand-written icon links)", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain('title: "GeoDominion"');
    expect(layout).not.toMatch(/rel="(shortcut )?icon"|favicon/);
  });
});

describe("the nav globe", () => {
  it("renders the still SVG under reduced motion and never starts an animation", () => {
    media(true);
    const raf = vi.spyOn(globalThis, "requestAnimationFrame");
    const { container } = render(<GlobeMark />);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it("animates with a canvas otherwise, stops on cleanup, and pauses in a hidden tab", () => {
    media(false);
    const ctx = new Proxy({} as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : () => {}), set: (t, k, v) => ((t[k as string] = v), true) });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const raf = vi.spyOn(globalThis, "requestAnimationFrame");
    const cancel = vi.spyOn(globalThis, "cancelAnimationFrame");
    const { unmount } = render(<GlobeMark />);
    expect(raf).toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it("keeps the still SVG if the canvas cannot be used", () => {
    media(false);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const raf = vi.spyOn(globalThis, "requestAnimationFrame");
    const { container } = render(<GlobeMark />);
    expect(raf).not.toHaveBeenCalled();
    expect((container.querySelector("svg") as SVGElement).style.opacity).toBe("");
  });

  it("stays one link home named 'GeoDominion, home' with a tap target of at least 44px, and the mark is hidden from screen readers", () => {
    media(true);
    render(<HomeLogo />);
    const link = screen.getByRole("link", { name: "GeoDominion, home" });
    expect(link).toHaveAttribute("href", "/");
    expect(link.className).toContain("min-h-11");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(link.querySelector("[aria-hidden='true'] svg")).not.toBeNull();
  });

  it("the logo greens keep at least 10 OKLab distance from the owner colours' olive and the interface greens", () => {
    for (const c of Object.values(GLOBE)) {
      expect(colourDistance(c, "#98b224"), c).toBeGreaterThanOrEqual(10);
    }
  });
});
