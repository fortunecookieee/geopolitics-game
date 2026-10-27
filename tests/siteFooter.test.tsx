// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { fakeAuthService } from "./helpers/fakeAuth";

const nav = vi.hoisted(() => ({ pathname: "/", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: nav.push, replace: nav.push }) }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

import { footerHidden, FOOTER_HIDDEN_ON, SiteFooter } from "@/components/footer/SiteFooter";

beforeEach(() => {
  nav.pathname = "/";
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderFooter(signedIn: boolean | null = false, hiddenOn?: readonly string[]) {
  const fake = fakeAuthService();
  render(
    <AuthProvider service={fake.service}>
      <SiteFooter hiddenOn={hiddenOn} />
    </AuthProvider>,
  );
  if (signedIn !== null) act(() => fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null));
}

describe("the site footer", () => {
  it("is the page's contentinfo landmark with the wordmark, the tagline and the [ SYS ] FOOTER tag", () => {
    renderFooter();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("GeoDominion")).toBeInTheDocument();
    expect(within(footer).getByText(/ten nations\. one world\./i)).toBeInTheDocument();
    expect(within(footer).getByText(/\[ sys \] footer/i)).toBeInTheDocument();
  });

  it("links to the right places: How it works, Log in, Sign up, Back to top, and two real credits", () => {
    renderFooter();
    const footer = screen.getByRole("contentinfo");
    const hrefs = Object.fromEntries(within(footer).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]));
    expect(hrefs).toEqual({
      "How it works": "/#how-it-works",
      "Log in": "/login",
      "Sign up": "/signup",
      "flag-icons": "https://github.com/lipis/flag-icons",
      "React Bits": "https://reactbits.dev",
      "Back to top": "#top",
    });
  });

  it("signed in: Log in and Sign up are replaced by the account (name) and Log out", () => {
    renderFooter(true);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
    expect(within(footer).queryByRole("link", { name: "Sign up" })).not.toBeInTheDocument();
    expect(within(footer).getByText("Ada")).toBeInTheDocument();
    expect(within(footer).getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("computes the year in code", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2031-03-01T12:00:00Z"));
    renderFooter();
    expect(screen.getByText("© 2031 GeoDominion")).toBeInTheDocument();
  });

  it("has the credits: UCT INF4001, flag-icons (MIT), React Bits, Gemini (AI-generated)", () => {
    renderFooter();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText(/built for uct inf4001/i)).toBeInTheDocument();
    expect(footer.textContent).toMatch(/flags from flag-icons \(MIT\)/i);
    expect(footer.textContent).toMatch(/effects from react bits/i);
    expect(within(footer).getByText(/commentary by gemini \(ai-generated\)/i)).toBeInTheDocument();
  });

  it("Back to top scrolls to the top; How it works scrolls to the section on the landing page", () => {
    renderFooter();
    const footer = screen.getByRole("contentinfo");
    expect(fireEvent.click(within(footer).getByRole("link", { name: "Back to top" }))).toBe(false);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    const section = document.createElement("section");
    section.id = "how-it-works";
    section.scrollIntoView = vi.fn();
    document.body.append(section);
    expect(fireEvent.click(within(footer).getByRole("link", { name: "How it works" }))).toBe(false);
    expect(section.scrollIntoView).toHaveBeenCalled();
    section.remove();
  });

  it("has no fake links, no form, no newsletter and no social links", () => {
    renderFooter();
    const footer = screen.getByRole("contentinfo");
    for (const a of within(footer).getAllByRole("link")) expect(a.getAttribute("href")).toMatch(/^(\/|https:\/\/|#top$)/);
    expect(footer.querySelector("form, input")).toBeNull();
    expect(footer.textContent).not.toMatch(/newsletter|instagram|linkedin|twitter|facebook|discord|github\b(?!\.com)/i);
  });

  it("a screen can turn it off: paths listed in FOOTER_HIDDEN_ON render no footer (none today)", () => {
    expect(FOOTER_HIDDEN_ON).toEqual([]);
    expect(footerHidden("/games/abc", ["/games/"])).toBe(true);
    expect(footerHidden("/", ["/games/"])).toBe(false);
    nav.pathname = "/games/abc";
    renderFooter(false, ["/games/"]);
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("follows the design: 14px mono near-white text, 44px links with neon hover, no animation, no packages, in the shared layout", () => {
    const src = readFileSync("src/components/footer/SiteFooter.tsx", "utf8");
    expect(src).toMatch(/font-mono text-sm uppercase tracking-\[0\.08em\]/);
    expect(src).not.toMatch(/text-xs|t-micro|\banimate-|framer|hugeicons|rounded|from ["']motion/);
    expect(src).toContain("HeaderLink"); // 44px targets, neon hover, grey focus ring
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toMatch(/\{children\}\s*\{\/\*[\s\S]*?\*\/\}\s*<SiteFooter \/>/);
    const pkg = readFileSync("package.json", "utf8");
    expect(pkg).not.toMatch(/framer-motion|"motion"|hugeicons/);
  });
});
