// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { HeroGlobe } from "@/components/landing/HeroGlobe";
import { HeroStrip } from "@/components/landing/HeroStrip";
import { LandingHero } from "@/components/landing/LandingHero";
import { heroGridPath, heroView, HERO_STILL, HERO_TURN_MS } from "@/lib/globe/hero";
import { fakeAuthService } from "./helpers/fakeAuth";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

function hero(user: { uid: string } | null) {
  const fake = fakeAuthService();
  render(
    <AuthProvider service={fake.service}>
      <LandingHero />
    </AuthProvider>,
  );
  act(() => fake.announce(user as never));
}

describe("the landing hero", () => {
  it("has the eyebrow, the headline, a two-line tagline and two buttons; the briefing box and the campaign card are gone", () => {
    hero(null);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Ten nations\. One world\./);
    expect(screen.getByText(/GeoDominion · world conquest/)).toBeInTheDocument();
    expect(screen.getByText(/Pick a country, face nine rivals/).querySelector("br")).not.toBeNull();
    expect(screen.queryByText(/briefing/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /start a campaign/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
  it("the primary is orange and goes to the sign-up page for a visitor; the outlined one goes to How it works", () => {
    hero(null);
    const primary = screen.getByRole("link", { name: /start a campaign/i });
    expect(primary).toHaveAttribute("href", "/signup");
    expect(primary.className).toContain("--fill-action");
    const how = screen.getByRole("link", { name: /how it works/i });
    expect(how).toHaveAttribute("href", "#how-it-works");
    expect(how.className).not.toContain("--fill-action");
    expect(how.className).toContain("--control-border");
  });
  it("signed in, the primary goes to /new-game as before", () => {
    hero({ uid: "u1" });
    expect(screen.getByRole("link", { name: /start a campaign/i })).toHaveAttribute("href", "/new-game");
  });
  it("only the primary button is orange: no other orange in the hero pieces", () => {
    for (const f of ["LandingHero", "HeroStrip", "HeroGlobe", "LabelChip"]) {
      const src = readFileSync(`src/components/landing/${f}.tsx`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(src, f).not.toMatch(/orange|fill-action/);
    }
  });
});

describe("the row of three framed boxes", () => {
  it("shows the shape of the game, four display-only chips and the rival line", () => {
    render(<HeroStrip />);
    const strip = screen.getByTestId("hero-strip");
    expect(strip.children).toHaveLength(3);
    expect(within(strip).getByText("10 nations · 9 rivals · hold all ten")).toBeInTheDocument();
    const chips = within(strip).getAllByRole("listitem").map((li) => li.textContent);
    expect(chips).toEqual(["Reinforce", "Attack", "Transfer", "Conquer"]);
    expect(within(strip).queryByRole("button")).not.toBeInTheDocument();
    expect(within(strip).queryByRole("link")).not.toBeInTheDocument();
    expect(within(strip).getByText("Aggressive rival")).toBeInTheDocument();
    expect(within(strip).getByText(/Your borders look weak\./)).toBeInTheDocument();
  });
});

describe("the hero globe", () => {
  it("the server markup is the still SVG and a hidden canvas, the same every time (no hydration mismatch)", () => {
    const a = renderToString(<HeroGlobe />);
    expect(a).toBe(renderToString(<HeroGlobe />));
    expect(a).toContain('data-testid="hero-globe-static"');
    expect(a).toContain('aria-hidden="true"');
    expect(a).toContain("opacity-0");
  });
  it("uses a flat 2D canvas only, never WebGL, and pauses off screen and in a hidden tab", () => {
    const src = readFileSync("src/components/landing/HeroGlobe.tsx", "utf8");
    expect(src).toContain('getContext("2d")');
    expect(src).not.toMatch(/getContext\(\s*["']webgl|experimental-webgl/i);
    expect(src).toMatch(/IntersectionObserver/);
    expect(src).toMatch(/visibilitychange/);
    expect(src).toMatch(/prefers-reduced-motion/);
    expect(src).toMatch(/cancelAnimationFrame/);
  });
  it("turns slowly and the still picture is a fixed view", () => {
    expect(heroView(0)).toEqual(HERO_STILL);
    expect(heroView(HERO_TURN_MS / 2).lon).toBeCloseTo(HERO_STILL.lon + 180, 5);
    expect(HERO_TURN_MS).toBeGreaterThanOrEqual(60000);
    expect(heroGridPath(HERO_STILL)).toMatch(/^M/);
  });
  it("under reduced motion it draws once and never starts the loop", async () => {
    const raf = vi.spyOn(window, "requestAnimationFrame");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
    const calls: string[] = [];
    const fake = { setTransform: () => calls.push("t"), clearRect: () => calls.push("clear"), createRadialGradient: () => ({ addColorStop() {} }), beginPath() {}, arc() {}, fill: () => calls.push("fill"), stroke() {}, moveTo() {}, lineTo() {}, set fillStyle(_v: unknown) {}, set strokeStyle(_v: unknown) {}, set lineWidth(_v: unknown) {}, set globalAlpha(_v: unknown) {}, set lineCap(_v: unknown) {}, set lineJoin(_v: unknown) {}, set shadowColor(_v: unknown) {}, set shadowBlur(_v: unknown) {} };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fake as never);
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 400 });
    render(<HeroGlobe />);
    expect(calls).toContain("fill"); // the still frame
    expect(raf).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  });
});
