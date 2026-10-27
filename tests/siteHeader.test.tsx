// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
  it("has the links in order: home, How it works, Log in, Sign up", () => {
    const header = renderHeader();
    expect(within(header).getAllByRole("link").map((a) => a.getAttribute("aria-label") ?? a.textContent)).toEqual([
      "GeoDominion, home",
      "How it works",
      "Log in",
      "Sign up",
    ]);
  });

  it("How it works leads to the section (/#how-it-works), and scrolls to it on the landing page", () => {
    const header = renderHeader();
    const link = within(header).getByRole("link", { name: "How it works" });
    expect(link).toHaveAttribute("href", "/#how-it-works");
    const section = document.createElement("section");
    section.id = "how-it-works";
    section.scrollIntoView = vi.fn();
    document.body.append(section);
    expect(fireEvent.click(link)).toBe(false);
    expect(section.scrollIntoView).toHaveBeenCalled();
    section.remove();
  });

  it("marks the current page with aria-current", () => {
    let header = renderHeader();
    expect(within(header).getByRole("link", { name: "GeoDominion, home" })).toHaveAttribute("aria-current", "page");
    expect(within(header).getByRole("link", { name: "Log in" })).not.toHaveAttribute("aria-current");
    document.body.innerHTML = "";
    nav.pathname = "/login";
    header = renderHeader();
    expect(within(header).getByRole("link", { name: "Log in" })).toHaveAttribute("aria-current", "page");
    expect(within(header).getByRole("link", { name: "GeoDominion, home" })).not.toHaveAttribute("aria-current");
  });

  it("the sound switch reads SOUND: ON / SOUND: OFF and has a pressed state", async () => {
    const header = renderHeader();
    const user = userEvent.setup();
    const toggle = within(header).getByRole("button", { name: /sound: on/i });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await user.click(toggle);
    expect(within(header).getByRole("button", { name: /sound: off/i })).toHaveAttribute("aria-pressed", "false");
  });

  it("phones: the MENU button opens a panel, Esc closes it and returns focus, and Tab stays inside while open", async () => {
    const header = renderHeader();
    const user = userEvent.setup();
    const menu = within(header).getByRole("button", { name: "Menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await user.click(menu);
    const panel = within(header).getByRole("navigation", { name: "Menu" });
    expect(within(header).getByRole("button", { name: "Close" })).toHaveAttribute("aria-expanded", "true");
    const items = [within(header).getByRole("button", { name: "Close" }), ...within(panel).getAllByRole("link"), ...within(panel).getAllByRole("button")];
    expect(items[1]).toHaveFocus();
    items[items.length - 1].focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(items[items.length - 1]).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(within(header).queryByRole("navigation", { name: "Menu" })).not.toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Menu" })).toHaveFocus();
  });

  it("phones: the menu closes on a tap outside and when a link is chosen", async () => {
    const header = renderHeader();
    const user = userEvent.setup();
    await user.click(within(header).getByRole("button", { name: "Menu" }));
    fireEvent.pointerDown(document.body);
    expect(within(header).queryByRole("navigation", { name: "Menu" })).not.toBeInTheDocument();
    await user.click(within(header).getByRole("button", { name: "Menu" }));
    await user.click(within(within(header).getByRole("navigation", { name: "Menu" })).getByRole("link", { name: "How it works" }));
    expect(within(header).queryByRole("navigation", { name: "Menu" })).not.toBeInTheDocument();
  });

  it("Log in and Sign up are always in the header (not only in the menu): Log in is a grey outlined box, Sign up a green box", () => {
    const header = renderHeader();
    const account = within(header).getByRole("navigation", { name: "Account" });
    expect(within(account).getByRole("link", { name: "Log in" }).className).toContain("[--cut-border:var(--control-border)]");
    expect(within(account).getByRole("link", { name: "Sign up" }).className).toContain("[--cut-fill:var(--phosphor)]");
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
