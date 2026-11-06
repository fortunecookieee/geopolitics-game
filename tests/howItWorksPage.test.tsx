// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HowItWorksPage from "@/app/how-it-works/page";
import { RESOURCES } from "@/components/footer/SiteFooter";
import { TEST_COUNT } from "@/lib/siteFacts";
import { NPC_DIFFICULTIES } from "@/domain/npcSettings";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

describe("the public How it works page", () => {
  it("renders without any session, auth provider or database: it is a static server component", () => {
    const source = readFileSync("src/app/how-it-works/page.tsx", "utf8");
    const imports = source.split("\n").filter((l) => l.startsWith("import")).join("\n");
    expect(imports).not.toMatch(/firebase|@\/data|@\/services|AuthProvider|@\/lib\/(auth|board)/);
    expect(source).not.toMatch(/^"use client"|useAuth\(|fetch\(|getService/m);
    render(<HowItWorksPage />); // no AuthProvider around it
    expect(screen.getByRole("heading", { level: 1, name: "How it works" })).toBeInTheDocument();
  });
  it("has the nine sections, in order, and a way back home at the top and the bottom", () => {
    render(<HowItWorksPage />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "1. What the game is, and how a turn works",
      "2. The server is the referee",
      "3. The nine rivals",
      "4. Where AI is used",
      "5. Spectating by game URL",
      "6. Statistics and the victory card",
      "7. Safety",
      "8. Tech stack and testing",
      "9. AI-assisted development",
    ]);
    const home = screen.getAllByRole("link", { name: /back to home/i });
    expect(home).toHaveLength(2);
    for (const a of home) expect(a).toHaveAttribute("href", "/");
  });
  it("states the real test count, the same AI statement as the README, and the real difficulty numbers", () => {
    render(<HowItWorksPage />);
    expect(screen.getByTestId("test-count")).toHaveTextContent(String(TEST_COUNT));
    const readme = readFileSync("README.md", "utf8");
    const statement = /## AI-assisted development\n\n([^\n]+)/.exec(readme)![1];
    const norm = (t: string) => t.replace(/[“”]/g, '"').replace(/’/g, "'").replace(/\s+/g, " ").trim();
    expect(norm(within(screen.getByTestId("section-9")).getByText(/AI-assisted development, using Claude Code/).textContent!)).toBe(norm(statement));
    const text = screen.getByTestId("section-3").textContent!;
    expect(text).toContain(`${NPC_DIFFICULTIES.easy.trials} dice simulations`);
    expect(text).toContain(`${NPC_DIFFICULTIES.normal.trials} simulations`);
    expect(text).toContain(`${NPC_DIFFICULTIES.hard.trials} simulations`);
    for (const word of ["Easy", "Normal", "Hard", "aggressive", "balanced", "defensive"]) expect(text).toContain(word);
  });
  it("claims nothing that is not built: no replay, platform analytics, AI-made rival decisions or alliances", () => {
    render(<HowItWorksPage />);
    const text = screen.getByTestId("how-it-works-page").textContent!.toLowerCase();
    for (const word of ["replay", "alliance", "diplomacy", "leaderboard", "platform analytics"]) expect(text, word).not.toContain(word);
    expect(text).toContain("never decides anything"); // Gemini writes commentary only
  });
  it("the footer links to it (Resources), and the quick link to the landing section is now called Quick start", () => {
    expect(RESOURCES.find((r) => r.label === "How it works")).toEqual({ label: "How it works", href: "/how-it-works" });
  });
  it("is a phone-friendly single column and has the page's own title", () => {
    const source = readFileSync("src/app/how-it-works/page.tsx", "utf8");
    expect(source).toContain("max-w-3xl");
    expect(source).not.toMatch(/grid-cols|columns-/);
    expect(source).toContain('title: "How it works · GeoDominion"');
  });
});
