// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HowItWorksPage, { metadata } from "@/app/how-it-works/page";
import { RESOURCES } from "@/components/footer/SiteFooter";
import { NPC_DIFFICULTIES } from "@/domain/npcSettings";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

describe("the public How to play page (at /how-it-works)", () => {
  it("renders without any session, auth provider or database: it is a static server component", () => {
    const source = readFileSync("src/app/how-it-works/page.tsx", "utf8");
    const imports = source.split("\n").filter((l) => l.startsWith("import")).join("\n");
    expect(imports).not.toMatch(/firebase|@\/data|@\/services|AuthProvider|@\/lib\/(auth|board)/);
    expect(source).not.toMatch(/^"use client"|useAuth\(|fetch\(|getService/m);
    render(<HowItWorksPage />); // no AuthProvider around it
    expect(screen.getByRole("heading", { level: 1, name: "How to play" })).toBeInTheDocument();
    expect(metadata.title).toBe("How to play · GeoDominion");
  });
  it("has the nine sections of the copy, in order, and a way back home at the top and the bottom", () => {
    render(<HowItWorksPage />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "1. The goal",
      "2. Your turn",
      "3. How a battle works",
      "4. Your rivals",
      "5. Fair play",
      "6. The commentary",
      "7. Watch and share",
      "8. Statistics and the victory card",
      "9. Good to know",
    ]);
    const home = screen.getAllByRole("link", { name: /back to home/i });
    expect(home).toHaveLength(2);
    for (const a of home) expect(a).toHaveAttribute("href", "/");
  });
  it("is the owner's copy: the removed sections and details are gone", () => {
    render(<HowItWorksPage />);
    const text = screen.getByTestId("how-it-works-page").textContent!;
    for (const gone of ["referee", "Tech stack", "Vitest", "Next.js", "AI-assisted development", "security headers", "Security headers", "rate limit", "Rate limits", "tests passed", "revision"]) expect(text, gone).not.toContain(gone);
    expect(screen.queryByTestId("test-count")).not.toBeInTheDocument();
  });
  it("states the difficulty numbers that the code really uses (hasty moves: 25%, about 1 turn in 25, never)", () => {
    expect(NPC_DIFFICULTIES.easy.blunderChance).toBe(0.25);
    expect(NPC_DIFFICULTIES.normal.blunderChance).toBe(0.04);
    expect(NPC_DIFFICULTIES.hard.blunderChance).toBe(0);
    render(<HowItWorksPage />);
    expect(screen.getByTestId("section-4").textContent).toContain("Easy rivals make a hasty move about one turn in four, Normal ones about one turn in 25, and Hard ones never do.");
  });
  it("claims nothing that is not built: no replay, platform analytics, AI-made rival decisions, alliances or leaderboard", () => {
    render(<HowItWorksPage />);
    const text = screen.getByTestId("how-it-works-page").textContent!.toLowerCase();
    for (const word of ["replay", "alliance", "diplomacy", "leaderboard", "platform analytics"]) expect(text, word).not.toContain(word);
    expect(text).toContain("the dice, the rules and every rival’s move come from ordinary game code"); // Gemini describes only
  });
  it("the footer's Resources links to it as How to play (the landing page keeps its Quick start link)", () => {
    expect(RESOURCES.find((r) => r.href === "/how-it-works")).toEqual({ label: "How to play", href: "/how-it-works" });
    expect(readFileSync("src/components/footer/SiteFooter.tsx", "utf8")).toContain("Quick start");
  });
  it("is a phone-friendly single column", () => {
    const source = readFileSync("src/app/how-it-works/page.tsx", "utf8");
    expect(source).toContain("max-w-3xl");
    expect(source).not.toMatch(/grid-cols|columns-/);
  });
});
