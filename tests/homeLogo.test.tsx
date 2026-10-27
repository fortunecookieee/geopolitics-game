// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

import { HomeLogo } from "@/components/HomeLogo";

beforeEach(() => {
  nav.pathname = "/";
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});

describe("the header name is the way home", () => {
  it("is a real link to / named 'GeoDominion, home', and keyboard focusable", () => {
    render(<HomeLogo />);
    const link = screen.getByRole("link", { name: "GeoDominion, home" });
    expect(link).toHaveAttribute("href", "/");
    link.focus();
    expect(link).toHaveFocus();
  });

  it("has the grey focus ring and neon hover of the other header links (the cut-host wrapper)", () => {
    render(<HomeLogo />);
    expect(screen.getByRole("link", { name: "GeoDominion, home" }).parentElement?.className).toContain("cut-host");
  });

  it("on the landing page it scrolls to the top instead of reloading (so the boot screen is not replayed)", () => {
    render(<HomeLogo />);
    const event = fireEvent.click(screen.getByRole("link", { name: "GeoDominion, home" }));
    expect(event).toBe(false); // default prevented
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("on any other page it is an ordinary link home", () => {
    nav.pathname = "/login";
    render(<HomeLogo />);
    expect(fireEvent.click(screen.getByRole("link", { name: "GeoDominion, home" }))).toBe(true);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("the header uses it and has no separate Home link", () => {
    const header = readFileSync("src/components/header/SiteHeader.tsx", "utf8");
    expect(header).toContain("<HomeLogo />");
    expect(header).not.toMatch(/>\s*Home\s*</);
    expect(readFileSync("src/app/layout.tsx", "utf8")).toContain("<SiteHeader />");
  });
});
