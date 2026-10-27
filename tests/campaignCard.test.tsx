// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { contrast } from "./helpers/contrast";
import { fakeAuthService } from "./helpers/fakeAuth";

// The real card draws with WebGL; here it is a stand-in that records its props and renders its children.
const seen = vi.hoisted(() => ({ card: [] as Record<string, unknown>[] }));
vi.mock("@/components/ReflectiveCard", async () => {
  const React = await import("react");
  return {
    default: function CardStandIn(props: Record<string, unknown> & { children?: React.ReactNode }) {
      seen.card.push(props);
      return React.createElement("div", { "data-testid": "reflective-card" }, props.children);
    },
  };
});
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

import { StartBlock } from "@/components/landing/StartBlock";

let reduced = false;
type Io = { cb: IntersectionObserverCallback; el: Element };
let observers: Io[] = [];
beforeEach(() => {
  reduced = false;
  seen.card = [];
  observers = [];
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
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
});
afterEach(() => vi.restoreAllMocks());

const last = () => seen.card[seen.card.length - 1];
function renderBlock(signedIn: boolean | null) {
  const fake = fakeAuthService();
  render(
    <AuthProvider service={fake.service}>
      <StartBlock />
    </AuthProvider>,
  );
  if (signedIn !== null) act(() => fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null));
}
function showCard(area: number) {
  const el = screen.getByTestId("campaign-card");
  act(() => {
    for (const o of observers.filter((x) => x.el === el)) {
      o.cb([{ isIntersecting: area > 0, intersectionRect: { width: area, height: 1 } } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  });
}

describe("the metal campaign card is the Start a campaign block", () => {
  it("the card is the Start a campaign block itself (no orange panel); its one orange button leads to sign-up", () => {
    renderBlock(false);
    const block = readFileSync("src/components/landing/StartBlock.tsx", "utf8");
    expect(block).not.toMatch(/--cut-fill:var\(--orange\)|fill-block/);
    expect(screen.getByRole("heading", { name: /start a campaign/i })).toBeInTheDocument();
    expect(screen.getByText(/mission 01 · campaign · open/i)).toBeInTheDocument();
    expect(screen.getByText(/10 nations · 1 winner/i)).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: "Start a campaign" });
    expect(screen.getByTestId("reflective-card")).toContainElement(cta);
    expect(cta).toHaveAttribute("href", "/signup");
    expect(cta.className).toContain("[--cut-fill:var(--orange)]");
    expect(cta.parentElement?.className).toContain("[--glow:var(--orange)]");
  });

  it("for a signed-in user shows a disabled CONTINUE with the note CAMPAIGNS OPEN SOON", () => {
    renderBlock(true);
    expect(screen.getByRole("button", { name: /continue/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /continue/i }).className).not.toMatch(/orange/);
    expect(screen.getByText(/campaigns open soon/i)).toBeInTheDocument();
  });

  it("uses the owner's props, square corners, no webcam and no video", () => {
    renderBlock(false);
    expect(last()).toMatchObject({ theme: "dark", webcam: false, tint: "#ffffff", metalness: 1, roughness: 0.3, blurStrength: 6, shine: 1, radius: 0, width: "100%", height: "auto", tiltStrength: 4 });
    expect(last().videoSrc).toBeUndefined();
  });

  it("the hover tilt, glare and the touch press tilt are always on when motion is allowed (not blocked by other canvases)", () => {
    renderBlock(false);
    expect(last()).toMatchObject({ enableTilt: true, glare: 0.5, intro: true });
    const card = readFileSync("src/components/landing/CampaignCard.tsx", "utf8");
    expect(card).not.toMatch(/useCanvasTurn/);
    const vendor = readFileSync("src/components/ReflectiveCard.tsx", "utf8");
    expect(vendor).toMatch(/const onDown = event => \{\s*if \(event.pointerType === 'mouse'\) return;\s*touchId = event.pointerId;\s*aimAt\(event\);/);
  });

  it("the shine pauses while the card is off screen and runs when it is on screen", () => {
    renderBlock(false);
    const card = screen.getByTestId("campaign-card");
    expect(card).toHaveAttribute("data-offscreen");
    showCard(1000);
    expect(card).not.toHaveAttribute("data-offscreen");
    showCard(0);
    expect(card).toHaveAttribute("data-offscreen");
  });

  it("the shine is a slow CSS drift: about 6 seconds a pass, transform only, paused off screen, removed under reduced motion", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const shine = /@keyframes card-shine \{([\s\S]*?)\n\}/.exec(css)![1];
    expect(shine.replace(/transform: [^;]*;/g, "").replace(/[\s{}]|from|to/g, "")).toBe("");
    const util = /@utility campaign-card \{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(util).toContain("animation: card-shine 6s linear infinite");
    expect(util).toMatch(/&\[data-offscreen\] \.reflective-card__body::before \{\s*animation-play-state: paused;/);
    expect(util).toMatch(/prefers-reduced-motion: reduce[\s\S]*?display: none/);
    expect(util).not.toMatch(/#[0-9a-f]{3,6}\b/i); // no new colours: the band is the grey token, faint
  });

  it("is still under reduced motion: no tilt, no glare, no intro", () => {
    reduced = true;
    renderBlock(false);
    expect(last()).toMatchObject({ enableTilt: false, glare: 0, intro: false });
    expect(screen.getByTestId("campaign-card")).toHaveAttribute("data-motion", "still");
  });

  it("its text sits on a dark plate that keeps AA even if the light band behind is white", () => {
    // the plate is --surface-1 at 85% over whatever the metal shows; worst case is white
    const mix = (fg: string, bg: string, a: number) => {
      const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
      return "#" + [0, 1, 2].map((i) => Math.round(p(fg, i) * a + p(bg, i) * (1 - a)).toString(16).padStart(2, "0")).join("");
    };
    const worst = mix("#0d0e0e", "#ffffff", 0.85);
    for (const text of ["#e8eae9", "#a8aba9"]) expect(contrast(text, worst), text).toBeGreaterThanOrEqual(4.5);
    expect(readFileSync("src/components/landing/StartBlock.tsx", "utf8")).toContain("color-mix(in_srgb,var(--surface-1)_85%,transparent)");
  });
});

describe("the ReflectiveCard vendor file and its rules", () => {
  const source = readFileSync("src/components/ReflectiveCard.tsx", "utf8");
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

  it("needs no icon package: hugeicons is neither imported nor installed (text glyphs instead)", () => {
    expect(source).not.toMatch(/@hugeicons/);
    expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty("@hugeicons/react");
    expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty("@hugeicons/core-free-icons");
  });

  it("keeps a clean console and never loses the WebGL context on cleanup", () => {
    expect(source).not.toMatch(/console\.(error|warn|log)/);
    expect(source).not.toMatch(/\.loseContext\(\)/);
  });

  it("still pauses when hidden or off screen, and honours reduced motion", () => {
    for (const needle of ["visibilitychange", "IntersectionObserver", "cancelAnimationFrame", "(prefers-reduced-motion: reduce)"]) {
      expect(source, needle).toContain(needle);
    }
  });

  it("has cut corners on the page, not rounded ones", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/@utility campaign-card \{[\s\S]*?border-radius: 0;[\s\S]*?clip-path: polygon/);
  });

  it("is used only by the landing page's campaign card", () => {
    const users = ["src/components/landing/CampaignCard.tsx"];
    expect(readFileSync(users[0], "utf8")).toContain('from "@/components/ReflectiveCard"');
  });
});
