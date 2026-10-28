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

// The metal card draws with WebGL; a stand-in that renders its children is enough here.
vi.mock("@/components/ReflectiveCard", async () => {
  const React = await import("react");
  return { default: (props: { children?: React.ReactNode }) => React.createElement("div", null, props.children) };
});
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
// soft-club.css is the experimental alternative theme (DESIGN.md 9.16); tests/softClub.test.ts checks it. These rules are about the dark theme.
const files = sourceFiles("src").filter((f) => !f.endsWith("soft-club.css")).map((f) => ({ f, text: readFileSync(f, "utf8") }));
const using = (needle: RegExp) => files.filter(({ text }) => needle.test(text)).map(({ f }) => f);

describe("colour block (DESIGN.md 9.9)", () => {
  it("--on-fill text passes AA on orange, and light text passes on the dark button", () => {
    expect(contrast(token("on-fill"), token("orange"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("text"), token("on-fill"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("on-fill"), token("orange"))).toBeGreaterThanOrEqual(3); // button edge against the block
  });

  it("'Start a campaign' is only in the orange block, not in the hero", () => {
    expect(readFileSync("src/components/landing/LandingHero.tsx", "utf8")).not.toMatch(/start a campaign/i);
    expect(readFileSync("src/components/landing/StartBlock.tsx", "utf8")).toMatch(/Start a campaign/);
  });

  it("the campaign card has no button for a visitor (the orange button was removed; Sign up is in the header)", () => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <StartBlock />
      </AuthProvider>,
    );
    act(() => fake.announce(null));
    expect(screen.getByRole("heading", { name: /start a campaign/i })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("contrast over the scanlines and the hero backdrop", () => {
  const mix = (fg: string, bg: string, a: number) => {
    const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
    return "#" + [0, 1, 2].map((i) => Math.round(p(fg, i) * a + p(bg, i) * (1 - a)).toString(16).padStart(2, "0")).join("");
  };

  it("scanlines (3.5% phosphor) do not push muted text below AA on a panel", () => {
    expect(contrast(token("muted"), mix(token("phosphor"), token("surface-1"), 0.035))).toBeGreaterThanOrEqual(4.5);
  });

  it("the hero text panel (surface-1 at 88%) keeps text and muted text AA even over the brightest backdrop colour (full phosphor)", () => {
    const worst = mix(token("surface-1"), token("phosphor"), 0.88);
    expect(contrast(token("text"), worst)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("muted"), worst)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("grey"), worst)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("phosphor"), worst)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("one look on every screen (DESIGN.md section 1)", () => {
  it("no light-theme, sky, cloud, glass, chrome, bubble or y2k code is left in src", () => {
    expect(using(/y2k|\bsky-\d|\bcloud\b|glass|chrome|bubble|parallax|navy|btn-blue|variant="gloss"/i)).toEqual([]);
  });

  it("the interface is --phosphor and the human is --gold; there is no amber and no lime", () => {
    expect(using(/--lime|--amber|\b(text|bg|border)-(lime|amber)\b/)).toEqual([]);
    expect(css).toMatch(/--phosphor: #1bac3d/);
    expect(css).toMatch(/--gold: #f0d947/);
  });

  it("the display font is VT323 (the owner's pick), not Michroma", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain("VT323");
    expect(layout).not.toMatch(/Michroma/i);
    expect(css).toContain("--font-display: var(--font-vt323)");
  });

  it("heavy WebGL (Dither, Radar, ReflectiveCard) is only used by the landing page and victory screens", () => {
    const zone = (f: string) => /src[\\/]components[\\/](landing|victory)[\\/]/.test(f) || f.endsWith(join("components", "BackgroundDither.tsx")) || f.endsWith(join("app", "page.tsx")) || f.endsWith("useCanvasTurn.ts") || f.endsWith(join("components", "webgl.ts"));
    const heavy = using(/<RadarScope\b|<BackgroundDither\b|<CampaignCard\b|from "@\/components\/Radar"|from "@\/components\/Dither"|from "@\/components\/ReflectiveCard"|BackgroundDither"/).filter((f) => !zone(f));
    expect(heavy).toEqual([]);
  });

  it("scanlines are on the header, the HUD panel and the landing hero, and nowhere else", () => {
    expect(using(/\bscanlines\b/).sort()).toEqual(
      [join("src", "app", "globals.css"), join("src", "components", "header", "SiteHeader.tsx"), join("src", "components", "hud", "HudPanel.tsx"), join("src", "components", "landing", "LandingHero.tsx"), join("src", "components", "landing", "BootScreen.tsx")].sort(),
    );
  });

  it("scanlines are removed under reduced motion", () => {
    expect(/@utility scanlines[\s\S]*?prefers-reduced-motion: reduce[\s\S]*?display: none/.test(css)).toBe(true);
  });
;

  it("the landing page has one blinking cursor in the hero (and one on the boot screen, which covers the page while it is open)", () => {
    expect(using(/<Cursor\s*\/>/).filter((f) => f.includes("landing")).sort()).toEqual(
      [join("src", "components", "landing", "BootScreen.tsx"), join("src", "components", "landing", "LandingHero.tsx")].sort(),
    );
  });

  it("the hero has one boxed > choice, How it works; the duplicate Log in choice is gone (the header has Log in and Sign up)", () => {
    const hero = readFileSync("src/components/landing/LandingHero.tsx", "utf8");
    expect(hero).toContain("<TerminalChoice");
    expect(hero).toContain('href="#how-it-works"');
    expect(hero.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/href="\/login"|Log in/);
    expect((hero.match(/<TerminalChoice/g) ?? []).length).toBe(1);
  });

  it("the vendor files never lose the WebGL context on cleanup (React dev mode re-runs it on the same canvas)", () => {
    for (const f of ["Dither", "Radar", "ReflectiveCard"]) expect(readFileSync(`src/components/${f}.tsx`, "utf8")).not.toMatch(/\.loseContext\(\)/);
  });
});

describe("neon buttons (DESIGN.md section 5)", () => {
  const host = /@utility cut-host \{([\s\S]*?)\n\}\n/.exec(css)![1];

  it("hover glow only applies where there is a real hover; touch gets the same glow on press", () => {
    expect(host).toMatch(/@media \(hover: hover\)[\s\S]*?&:hover/);
    expect(host).toMatch(/&:active:not/);
    expect(host).not.toMatch(/&:where\(:hover/); // no bare hover rule that would stick on touch
  });

  it("keyboard focus keeps the visible 2px grey ring and also gets the glow", () => {
    expect(host).toMatch(/&:has\(:focus-visible\)\s*\{[^}]*outline: 2px solid var\(--grey\)[^}]*outline-offset: 2px/);
    expect(host).toMatch(/:has\(:focus-visible\)[^{]*\{[^}]*drop-shadow/);
  });

  it("the edge goes to the full glow colour on hover, press and focus", () => {
    expect((host.match(/--cut-border: var\(--glow\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("the flicker is one soft dip of at most 15% over at most 320ms, and the pulse is slow (2.4s)", () => {
    const flicker = /@keyframes neon-flicker \{([\s\S]*?)\n\}/.exec(css)![1];
    expect((flicker.match(/opacity:/g) ?? []).length).toBe(1);
    expect(Number(/opacity: ([\d.]+)/.exec(flicker)![1])).toBeGreaterThanOrEqual(0.85);
    expect(host).toMatch(/neon-flicker 320ms ease-out 1/);
    expect(host).toMatch(/neon-pulse 2\.4s ease-in-out 320ms infinite/);
  });

  it("reduced motion removes the spread, the flicker and the pulse", () => {
    const reduce = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*)\n\}\s*$/.exec(css)![1];
    expect(reduce).toMatch(/\.cut-host \{[^}]*animation: none !important[^}]*transition: none/);
  });

  it("a disabled button gets no glow", () => {
    expect(host).toContain(':not(:has(:disabled, [aria-disabled="true"]))');
  });

  it("the glow colour follows the variant", () => {
    const buttons = readFileSync("src/components/ui/button.tsx", "utf8");
    expect(buttons).toContain('attack: "[--glow:var(--orange)]"');
    expect(buttons).toContain('danger: "[--glow:var(--danger)]"');
    expect(buttons).toContain('default: "[--glow:var(--phosphor)]"');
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
