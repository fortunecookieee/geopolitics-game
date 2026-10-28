// @vitest-environment jsdom
import "./helpers/dom";
import { act, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BackgroundDither } from "@/components/BackgroundDither";
import { BootScreen, BOOT_TOTAL_MS, resetBootForTests } from "@/components/landing/BootScreen";
import { LandingPage } from "@/components/landing/LandingPage";
import { resetWebGL2CheckForTests } from "@/components/webgl";
import { BOOT_SCRIPT, BOOT_SEEN_KEY } from "@/lib/bootGate";
import { fakeAuthService } from "./helpers/fakeAuth";

// The boot gate: a head script marks a first landing-page visit before the first paint, CSS hides the page behind the boot
// screen's black, the boot screen takes over from that state, and the canvases wait for it to end.

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

let reduced = false;
const root = () => document.documentElement;
const runScript = () => new Function(BOOT_SCRIPT)();

beforeEach(() => {
  reduced = false;
  window.sessionStorage.clear();
  window.history.pushState({}, "", "/");
  root().removeAttribute("data-boot");
  resetBootForTests();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the head script", () => {
  it("marks a first visit to the landing page", () => {
    runScript();
    expect(root().getAttribute("data-boot")).toBe("pending");
  });
  it("does not mark other routes", () => {
    for (const path of ["/login", "/games", "/games/abc", "/new-game", "/signup"]) {
      window.history.pushState({}, "", path);
      runScript();
      expect(root().hasAttribute("data-boot"), path).toBe(false);
    }
  });
  it("does not mark a repeat visit in the same session", () => {
    window.sessionStorage.setItem(BOOT_SEEN_KEY, "1");
    runScript();
    expect(root().hasAttribute("data-boot")).toBe(false);
  });
  it("does not mark under reduced motion", () => {
    reduced = true;
    runScript();
    expect(root().hasAttribute("data-boot")).toBe(false);
  });
  it("still marks a first visit when storage is blocked, and never throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(runScript).not.toThrow();
    expect(root().getAttribute("data-boot")).toBe("pending");
    vi.restoreAllMocks();
  });
  it("never throws even when the browser pieces are missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(runScript).not.toThrow();
  });
  it("is tiny and dependency-free", () => {
    expect(BOOT_SCRIPT.length).toBeLessThan(600);
    expect(BOOT_SCRIPT).not.toMatch(/import|require|fetch|console/);
  });
});

describe("the layout", () => {
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  it("puts the script in the head and suppresses the hydration warning on <html> only", () => {
    expect(layout).toMatch(/<head>[\s\S]*dangerouslySetInnerHTML=\{\{ __html: BOOT_SCRIPT \}\}[\s\S]*<\/head>/);
    expect(layout.match(/suppressHydrationWarning/g)).toHaveLength(1); // on <html> only
    expect(layout).toMatch(/<html[^>]*[\s\S]*?suppressHydrationWarning[\s\S]*?>\s*<head>/);
  });
});

describe("the CSS", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  it("covers the page in black and hides the content while pending, and not otherwise", () => {
    expect(css).toMatch(/html\[data-boot="pending"\]::before\s*\{[^}]*position: fixed;[^}]*inset: 0;[^}]*background: var\(--bg\);/);
    expect(css).toMatch(/html\[data-boot="pending"\] body > :not\(\.boot-overlay\)\s*\{[^}]*visibility: hidden;/);
    expect(css.match(/data-boot="pending"/g)!.length).toBeGreaterThanOrEqual(4);
    expect(css).not.toMatch(/\n\s*(body|main|html)\s*\{[^}]*visibility: hidden/); // nothing hides the page without the attribute
  });
  it("has the 5-second safety net that reveals the page by CSS alone", () => {
    expect(css).toMatch(/@keyframes boot-gate-lift\s*\{\s*to\s*\{[^}]*visibility: hidden;/);
    expect(css).toMatch(/@keyframes boot-gate-show\s*\{\s*to\s*\{[^}]*visibility: visible;/);
    expect(css).toMatch(/animation: boot-gate-lift 0s linear 5s forwards;/);
    expect(css).toMatch(/animation: boot-gate-show 0s linear 5s forwards;/);
  });
  it("never hides anything under reduced motion", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[\s\S]*?html\[data-boot="pending"\]::before\s*\{\s*display: none;/);
  });
});

describe("the boot screen takes over from the same state", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it("keeps the gate while it is open, lets the page show while it fades, and clears it when gone", () => {
    runScript();
    render(<BootScreen />);
    expect(root().getAttribute("data-boot")).toBe("pending");
    advance(BOOT_TOTAL_MS - 300);
    expect(root().getAttribute("data-boot")).toBe("leaving");
    advance(300);
    expect(root().hasAttribute("data-boot")).toBe(false);
  });
  it("Esc and Skip clear it the same way", () => {
    runScript();
    render(<BootScreen />);
    act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(root().getAttribute("data-boot")).toBe("leaving");
    advance(300);
    expect(root().hasAttribute("data-boot")).toBe(false);
  });
  it("a repeat visit clears a gate that was set, so the page is never stuck hidden", () => {
    window.sessionStorage.setItem(BOOT_SEEN_KEY, "1");
    root().setAttribute("data-boot", "pending");
    render(<BootScreen />);
    expect(root().hasAttribute("data-boot")).toBe(false);
  });
  it("leaving the page clears it", () => {
    runScript();
    const view = render(<BootScreen />);
    view.unmount();
    expect(root().hasAttribute("data-boot")).toBe(false);
  });
});

describe("the canvases wait for the boot screen", () => {
  it("the background stays on its static fallback while the gate is set", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ isContextLost: () => false, getExtension: () => null } as never);
    resetWebGL2CheckForTests();
    root().setAttribute("data-boot", "pending");
    const view = render(<BackgroundDither />);
    expect(view.getByTestId("background-dither")).toHaveAttribute("data-mode", "fallback");
    resetWebGL2CheckForTests();
    vi.restoreAllMocks();
  });
  it("both canvases check the gate before going live", () => {
    expect(readFileSync("src/components/BackgroundDither.tsx", "utf8")).toMatch(/const live = webgl === "yes" && !failed && !booting;/);
    expect(readFileSync("src/components/landing/RadarScope.tsx", "utf8")).toMatch(/&& !booting;/);
  });
});

describe("hydration of the landing page", () => {
  function hydrate(gate: boolean) {
    const observer = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
    // jsdom does not tie a video's `muted` property to its attribute the way real browsers do; this makes it behave like a browser.
    Object.defineProperty(HTMLMediaElement.prototype, "muted", {
      configurable: true,
      get() {
        return this.hasAttribute("muted");
      },
      set(value: boolean) {
        if (value) this.setAttribute("muted", "");
        else this.removeAttribute("muted");
      },
    });
    vi.stubGlobal("ResizeObserver", observer);
    vi.stubGlobal("IntersectionObserver", observer);
    const fake = fakeAuthService();
    const tree = (
      <AuthProvider service={fake.service}>
        <LandingPage />
      </AuthProvider>
    );
    root().removeAttribute("data-boot");
    const html = renderToString(tree); // the server never has the attribute
    expect(html).not.toContain("data-boot");
    if (gate) root().setAttribute("data-boot", "pending"); // set by the head script before React starts
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const recoverable: unknown[] = [];
    const errors = vi.spyOn(console, "error");
    act(() => {
      hydrateRoot(container, tree, { onRecoverableError: (e) => recoverable.push(e) });
    });
    const logged = errors.mock.calls.map((c) => String(c[0]));
    errors.mockRestore();
    container.remove();
    return { html, recoverable, logged };
  }

  it("has no hydration errors with the attribute absent", () => {
    const { recoverable, logged } = hydrate(false);
    expect(recoverable).toEqual([]);
    expect(logged.filter((l) => /hydrat|did not match|mismatch/i.test(l))).toEqual([]);
  });
  it("has no hydration errors with the attribute present", () => {
    const { recoverable, logged } = hydrate(true);
    expect(recoverable).toEqual([]);
    expect(logged.filter((l) => /hydrat|did not match|mismatch/i.test(l))).toEqual([]);
  });
  it("the server HTML holds the whole landing page and no boot screen, so search engines and no-script visitors get the page", () => {
    const { html } = hydrate(false);
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain("<main");
    expect(html.length).toBeGreaterThan(2000);
  });
});
