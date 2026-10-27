// @vitest-environment jsdom
import "./helpers/dom";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { HudPanel } from "@/components/hud/HudPanel";
import { PageVisibility } from "@/components/hud/PageVisibility";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { StartBlock } from "@/components/landing/StartBlock";
import { contrast } from "./helpers/contrast";
import { fakeAuthService } from "./helpers/fakeAuth";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
const token = (name: string) => /#[0-9a-fA-F]{6}/.exec(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(root)?.[0] ?? "")![0].toLowerCase();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}
const files = sourceFiles("src").map((f) => ({ f, text: readFileSync(f, "utf8") }));
const using = (needle: RegExp) => files.filter(({ text }) => needle.test(text)).map(({ f }) => f);

describe("colour block (DESIGN.md 9.9)", () => {
  it("--on-fill text passes AA on orange and lime, and light text passes on the dark button", () => {
    expect(contrast(token("on-fill"), token("orange"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("on-fill"), token("lime"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("text"), token("on-fill"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("on-fill"), token("orange"))).toBeGreaterThanOrEqual(3); // button edge against the block
  });

  it("scanlines (3.5% ice) do not push muted text below AA on a panel", () => {
    const mix = (a: string, b: string, t: number) => {
      const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
      return "#" + [0, 1, 2].map((i) => Math.round(p(a, i) * t + p(b, i) * (1 - t)).toString(16).padStart(2, "0")).join("");
    };
    expect(contrast(token("muted"), mix(token("ice"), token("surface-1"), 0.035))).toBeGreaterThanOrEqual(4.5);
  });

  it("'Start a campaign' is only in the orange block, not in the hero", () => {
    expect(readFileSync("src/components/landing/LandingHero.tsx", "utf8")).not.toMatch(/start a campaign/i);
    expect(readFileSync("src/components/landing/StartBlock.tsx", "utf8")).toMatch(/Start a campaign/);
  });

  it("the block sends a signed-out visitor to sign-up with a dark button", () => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <StartBlock />
      </AuthProvider>,
    );
    act(() => fake.announce(null));
    expect(screen.getByRole("link", { name: "Start a campaign" })).toHaveAttribute("href", "/signup");
  });
});

describe("rules for the signature details", () => {
  it("light-zone gloss (y2k-* classes, glass panels, gloss buttons, bubbles, radar) is only used in the gloss zone", () => {
    const zone = (f: string) => /src[\\/]components[\\/](landing|victory)[\\/]/.test(f) || /src[\\/]app[\\/](login|signup)[\\/]/.test(f);
    const allowed = new Set([
      join("src", "app", "globals.css"),
      join("src", "components", "ui", "button.tsx"),
      join("src", "components", "hud", "HudPanel.tsx"),
      join("src", "components", "GradientBackdrop.tsx"),
    ]);
    const offenders = using(/y2k-|variant="gloss"|<GlassBubbles\b|<RadarScope\b|\bglass\b/).filter((f) => !zone(f) && !allowed.has(f));
    expect(offenders).toEqual([]);
    expect(using(/<GlassBubbles\b/)).toEqual([join("src", "components", "landing", "LandingHero.tsx")]);
  });

  it("the old dark Y2K tokens and the chrome cluster are gone", () => {
    expect(css).not.toMatch(/--y2k-/);
    expect(using(/ChromeCluster|ChromeOrb/)).toEqual([]);
  });

  it("the landing page has no blinking cursor, and only the dark radar panel is outside the glass", () => {
    expect(using(/<Cursor\s*\/>/).filter((f) => f.includes("landing"))).toEqual([]);
    expect(readFileSync("src/components/hud/HudPanel.tsx", "utf8")).toMatch(/glass \? "y2k-glass" : !flat && "scanlines"/);
  });

  it("scanlines are only on the header and the HUD panel", () => {
    expect(using(/\bscanlines\b/).sort()).toEqual([join("src", "app", "globals.css"), join("src", "app", "layout.tsx"), join("src", "components", "hud", "HudPanel.tsx")].sort());
  });

  it("scanlines are removed under reduced motion, and the texture is static and ignores clicks", () => {
    expect(/@utility scanlines[\s\S]*?prefers-reduced-motion: reduce[\s\S]*?display: none/.test(css)).toBe(true);
    const texture = /body::before\s*\{([\s\S]*?)\}/.exec(css)![1];
    expect(texture).toContain("pointer-events: none");
    expect(texture).not.toMatch(/animation|transition/);
  });

  it("the Gradient ASCII cleanup never loses the WebGL context (React dev mode re-runs it on the same canvas)", () => {
    expect(readFileSync("src/components/GradientASCII.tsx", "utf8")).not.toMatch(/\.loseContext\(\)/);
  });
});

describe("HUD pieces", () => {
  it("HudPanel names the panel with its label tag", () => {
    render(<HudPanel label="[ 01 ] Pick">body</HudPanel>);
    expect(screen.getByRole("region", { name: "[ 01 ] Pick" })).toBeInTheDocument();
  });

  it("SegmentedBar fills the right number of segments and exposes a progressbar with a text value", () => {
    render(<SegmentedBar label="Round" value={4} max={10} segments={10} valueText="TURN 4/10" />);
    expect(screen.getByRole("progressbar", { name: "Round" })).toHaveAttribute("aria-valuenow", "4");
    expect(screen.getAllByTestId("segment").filter((s) => s.dataset.filled === "true")).toHaveLength(4);
    expect(screen.getByText("TURN 4/10")).toBeInTheDocument();
  });

  it("an indeterminate SegmentedBar says LOADING and has no value", () => {
    render(<SegmentedBar label="Loading" />);
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
    expect(screen.getByText("LOADING…")).toBeInTheDocument();
  });

  it("PageVisibility marks <html> while the tab is hidden and clears it when shown", () => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    const { unmount } = render(<PageVisibility />);
    expect(document.documentElement).not.toHaveAttribute("data-page-hidden");
    act(() => {
      hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(document.documentElement).toHaveAttribute("data-page-hidden");
    act(() => {
      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(document.documentElement).not.toHaveAttribute("data-page-hidden");
    unmount();
  });
});

describe("light zone contrast (DESIGN.md 9.7)", () => {
  const mix = (fg: string, bg: string, a: number) => {
    const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
    return "#" + [0, 1, 2].map((i) => Math.round(p(fg, i) * a + p(bg, i) * (1 - a)).toString(16).padStart(2, "0")).join("");
  };
  const glassOverSky3 = mix("#ffffff", token("sky-3"), 0.5);
  const glassOverAscii = mix("#ffffff", "#84a5db", 0.5);
  const surfaces = ["sky-1", "sky-2", "sky-3", "cloud"].map((n) => [n, token(n)] as const);
  const all = [...surfaces, ["glass over sky-3", glassOverSky3] as const, ["glass over the darkest ASCII colour", glassOverAscii] as const];

  it("navy text passes 4.5:1 on every background it sits on, and on the lime and orange blocks", () => {
    for (const [name, bg] of all) expect(contrast(token("navy"), bg), name).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("navy"), token("lime"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("navy"), token("orange"))).toBeGreaterThanOrEqual(4.5);
  });

  it("navy-soft passes 4.5:1 on every background it sits on", () => {
    for (const [name, bg] of all) expect(contrast(token("navy-soft"), bg), name).toBeGreaterThanOrEqual(4.5);
  });

  it("every stop of the headline gradient, and the drifting sheen, passes 4.5:1 on the glass panel behind the headline", () => {
    for (const stop of ["navy", "navy-mid", "navy-sheen"]) {
      expect(contrast(token(stop), glassOverSky3), `${stop} on glass over sky-3`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(stop), glassOverAscii), `${stop} on glass over ascii`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(token("navy-mid"), token("sky-3"))).toBeGreaterThanOrEqual(4.5);
  });

  it("the cloud-white button label passes 4.5:1 on both button blues, and the highlight band stays above the label", () => {
    expect(contrast(token("cloud"), token("btn-blue-top"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("cloud"), token("btn-blue-bottom"))).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(/rgb\(255 255 255 \/ 0\.45\) 0 28%/);
  });

  it("the accent word is a lime block with navy text, never lime text on a light background", () => {
    expect(/@utility y2k-mark[\s\S]*?--cut-fill: var\(--lime\)[\s\S]*?color: var\(--navy\)/.test(css)).toBe(true);
  });

  it("the button shimmer and the headline sheen are off under reduced motion, and nothing flashes (sheen 9s, shimmer 600ms once)", () => {
    expect(/@utility y2k-button[\s\S]*?prefers-reduced-motion: reduce[\s\S]*?display: none/.test(css)).toBe(true);
    expect(css).toMatch(/\.y2k-title,\s*\.y2k-drift\s*\{\s*animation: none/);
    expect(css).toContain("animation: y2k-sheen 9s");
  });
});
