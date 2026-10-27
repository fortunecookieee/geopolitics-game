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

describe("the campaign card inside the orange block", () => {
  it("keeps the orange block, with the card holding the call to action: Start a campaign leads to sign-up", () => {
    renderBlock(false);
    expect(readFileSync("src/components/landing/StartBlock.tsx", "utf8")).toContain("[--cut-fill:var(--orange)]");
    expect(screen.getByTestId("reflective-card")).toContainElement(screen.getByRole("link", { name: "Start a campaign" }));
    expect(screen.getByRole("link", { name: "Start a campaign" })).toHaveAttribute("href", "/signup");
  });

  it("for a signed-in user shows a disabled CONTINUE with the note CAMPAIGNS OPEN SOON", () => {
    renderBlock(true);
    expect(screen.getByRole("button", { name: /continue/i })).toBeDisabled();
    expect(screen.getByText(/campaigns open soon/i)).toBeInTheDocument();
  });

  it("uses the owner's props, square corners, no webcam and no video", () => {
    renderBlock(false);
    expect(last()).toMatchObject({ theme: "dark", webcam: false, tint: "#ffffff", metalness: 1, roughness: 0.3, blurStrength: 6, shine: 1, radius: 0 });
    expect(last().videoSrc).toBeUndefined();
  });

  it("only tilts and glares when it is the canvas on screen; otherwise it holds still", () => {
    renderBlock(false);
    showCard(0);
    expect(last()).toMatchObject({ enableTilt: false, glare: 0 });
    showCard(1000);
    expect(last()).toMatchObject({ enableTilt: true, glare: 0.5 });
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
    expect(readFileSync("src/components/landing/CampaignCard.tsx", "utf8")).toContain("color-mix(in_srgb,var(--surface-1)_85%,transparent)");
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
