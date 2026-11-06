// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
afterEach(() => vi.unstubAllGlobals());

async function open(status: "won" | "lost") {
  const game = makeGame({ status, isHumanTurn: false, winnerId: status === "won" ? HUMAN : "p4", result: { outcome: status, winnerId: null, winnerName: null, rounds: 6, conquests: 3, countriesConquered: [] } });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/events") ? { events: history(), hasMore: false, nextAfterSeq: 0 } : { game }), { status: 200 })));
  const view = render(<VictoryScreen gameId="g1" />);
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  return view;
}

describe("the result page on a wide screen", () => {
  for (const status of ["won", "lost"] as const) {
    it(`${status}: two columns from 1024px; heading, standings and ending on the left, statistics on the right, nothing removed`, async () => {
      await open(status);
      const layout = screen.getByTestId("result-layout");
      expect(layout.className).toContain("lg:grid-cols-");
      const main = screen.getByTestId("result-main");
      const stats = screen.getByTestId("result-stats");
      expect(main.parentElement).toBe(layout);
      expect(stats.parentElement).toBe(layout);
      expect(within(main).getByTestId("outcome")).toBeInTheDocument();
      expect(within(main).getByRole("table", { name: "Final standings" })).toBeInTheDocument();
      expect(within(main).getByRole("navigation", { name: "Next" })).toBeInTheDocument();
      expect(within(stats).getByTestId("stats")).toBeInTheDocument();
      expect(within(stats).getByRole("region", { name: "By nation" })).toBeInTheDocument();
      expect(within(stats).getByRole("region", { name: "Your territory by round" })).toBeInTheDocument();
      expect(main.contains(stats)).toBe(false);
    });
  }
  it("the statistics column is sticky and scrolls inside itself, and can be reached by keyboard", async () => {
    await open("won");
    const stats = screen.getByTestId("result-stats");
    expect(stats.className).toContain("lg:sticky");
    expect(stats.className).toContain("lg:overflow-y-auto");
    expect(stats.className).toContain("lg:max-h-");
    expect(stats).toHaveAttribute("tabindex", "0");
  });
  it("is a wide container from 1024px and uses larger text than the old micro type", async () => {
    expect(readFileSync("src/app/games/[id]/victory/page.tsx", "utf8")).toContain("lg:max-w-[1200px]");
    await open("won");
    expect(screen.getByRole("table", { name: "Final standings" }).className).toContain("lg:text-base");
    expect(screen.getByText("Rounds played").className).toContain("lg:text-sm"); // 14px on a wide screen (was 12px)
  });
});

describe("the game screen after GAME OVER", () => {
  it("does not draw the empty COMMAND panel; the GAME OVER box holds the one View result button", () => {
    const board = readFileSync("src/components/board/BoardScreen.tsx", "utf8");
    expect(board).toMatch(/\{finished \? null : \(\s*<div\s+ref=\{bar\}/);
    expect(board).toContain('data-testid="game-over"');
  });
});
