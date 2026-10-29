// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import NotFound from "@/app/not-found";
import ErrorPage from "@/app/error";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

describe("the 404 page", () => {
  it("says plainly the page does not exist and links home", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: /does not exist/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to geodominion/i })).toHaveAttribute("href", "/");
  });
});

describe("the error page", () => {
  it("offers try again (which calls reset) and a way home, and never shows the error's text", () => {
    const reset = vi.fn();
    render(<ErrorPage error={Object.assign(new Error("secret document games/abc"), { digest: "d1" })} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: /back to geodominion/i })).toHaveAttribute("href", "/");
    expect(document.body.textContent).not.toMatch(/secret|games\/abc|d1/);
  });

  it("the global error page carries its own html and body and a home link", () => {
    const source = readFileSync("src/app/global-error.tsx", "utf8");
    expect(source).toMatch(/"use client"/);
    expect(source).toMatch(/<html[\s\S]*<body/);
    expect(source).toMatch(/href="\/"/);
    expect(source).not.toMatch(/error\.message|error\.stack/);
  });
});

describe("robots.txt", () => {
  it("allows the landing page and disallows /api and /games", () => {
    const r = robots().rules as { userAgent: string; allow: string; disallow: string[] };
    expect(r.allow).toBe("/");
    expect(r.disallow).toEqual(expect.arrayContaining(["/api/", "/games/"]));
  });
});
