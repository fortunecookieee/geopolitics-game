// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { fakeAuthService } from "./helpers/fakeAuth";

const nav = vi.hoisted(() => ({ pathname: "/", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: nav.push, replace: nav.push }) }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

import { SiteHeader } from "@/components/header/SiteHeader";

beforeEach(() => {
  nav.pathname = "/";
  window.localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

function renderHeader(signedIn: boolean | null = false) {
  const fake = fakeAuthService();
  render(
    <AuthProvider service={fake.service}>
      <SiteHeader />
    </AuthProvider>,
  );
  if (signedIn !== null) act(() => fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null));
  return screen.getByRole("banner");
}

describe("the site header", () => {
  it("has the links in order: home, Log in, Sign up (no How it works: the hero and the footer have it)", () => {
    const header = renderHeader();
    expect(within(header).getAllByRole("link").map((a) => a.getAttribute("aria-label") ?? a.textContent)).toEqual([
      "GeoDominion, home",
      "Log in",
      "Sign up",
    ]);
    expect(within(header).queryByRole("link", { name: /how it works/i })).not.toBeInTheDocument();
    expect(header.textContent).not.toMatch(/how it works/i);
  });

  it("the hero and the footer still have How it works", () => {
    expect(readFileSync("src/components/landing/LandingHero.tsx", "utf8")).toContain('href="#how-it-works"');
    expect(readFileSync("src/components/footer/SiteFooter.tsx", "utf8")).toContain('href="/#how-it-works"');
  });

  it("the sound switch reads SOUND: ON / SOUND: OFF and has a pressed state", async () => {
    const header = renderHeader();
    const user = userEvent.setup();
    const toggle = within(header).getByRole("button", { name: /sound: on/i });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await user.click(toggle);
    expect(within(header).getByRole("button", { name: /sound: off/i })).toHaveAttribute("aria-pressed", "false");
  });

  it("phones: there is no MENU panel any more; SOUND is in the top row next to the name, and Log in and Sign up are on the second row", () => {
    const header = renderHeader();
    expect(within(header).queryByRole("button", { name: /menu|close/i })).not.toBeInTheDocument();
    expect(within(header).getByRole("button", { name: /sound: on/i })).toBeInTheDocument();
    const src = readFileSync("src/components/header/SiteHeader.tsx", "utf8");
    expect(src).toContain("basis-full md:basis-auto"); // the account strip is its own row on phones
    expect(src).not.toMatch(/PhoneMenu/);
  });

  it("Log in and Sign up are always in the header (not only in the menu): Log in is a grey outlined box, Sign up a green box", () => {
    const header = renderHeader();
    const account = within(header).getByRole("navigation", { name: "Account" });
    expect(within(account).getByRole("link", { name: "Log in" }).className).toContain("[--cut-border:var(--control-border)]");
    expect(within(account).getByRole("link", { name: "Sign up" }).className).toContain("[--cut-fill:var(--fill-primary)]");
  });

  it("signed in: the account strip shows the name and Log out", () => {
    const header = renderHeader(true);
    expect(within(header).getByText("Ada")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("is sticky, readable and easy to hit: 14px uppercase mono, near-white, 44px targets, 16px gaps, 56px bar, scroll padding", () => {
    const header = readFileSync("src/components/header/SiteHeader.tsx", "utf8");
    const link = readFileSync("src/components/header/HeaderLink.tsx", "utf8");
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(header).toMatch(/sticky top-0/);
    expect(header).toMatch(/md:min-h-14/);
    expect(header).toMatch(/gap-x-4/);
    expect(link).toMatch(/min-h-11 min-w-11/);
    expect(link).toMatch(/text-sm font-normal uppercase tracking-\[0\.08em\] text-text/);
    expect(link).toMatch(/hover:underline focus-visible:underline aria-\[current=page\]:underline/);
    expect(css).toMatch(/scroll-padding-top: var\(--header-h\)/);
    expect(readFileSync("src/components/landing/HowItWorks.tsx", "utf8")).toContain("scroll-mt-[var(--header-h)]");
  });
});
