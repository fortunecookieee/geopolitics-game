// @vitest-environment jsdom
import "./helpers/dom";
import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { StatsPanel } from "@/components/victory/StatsPanel";
import { type GameView } from "@/lib/board";
import { smallLog } from "./helpers/statsLog";

// The statistics panel shows what computeGameStats worked out of the saved events (hand-made log in tests/helpers/statsLog.ts).

const game = (): GameView => ({
  id: "g1",
  ownerName: "Ada",
  status: "won",
  round: 3,
  currentPlayerId: "p0",
  humanPlayerId: "p0",
  isHumanTurn: false,
  winnerId: "p0",
  result: null,
  pendingReinforcements: 0,
  hasAttackedThisTurn: false,
  activeAttack: null,
  conquestPending: false,
  players: [
    { id: "p0", name: "Ada", isHuman: true, eliminated: false, countryCount: 2 },
    { id: "p1", name: "Brazil", isHuman: false, eliminated: true, countryCount: 0 },
    { id: "p2", name: "Chile", isHuman: false, eliminated: false, countryCount: 1 },
  ],
  countries: [
    { code: "AA", name: "Aland", soldierValue: 1, ownerId: "p0", soldiers: 2 },
    { code: "BB", name: "Bland", soldierValue: 1, ownerId: "p0", soldiers: 3 },
    { code: "CC", name: "Cland", soldierValue: 1, ownerId: "p2", soldiers: 4 },
  ],
  revision: 1,
  lastSeq: 16,
});

describe("StatsPanel", () => {
  it("shows the headline numbers worked out from the events", () => {
    render(<StatsPanel game={game()} events={smallLog()} />);
    expect(screen.getByTestId("stat-rounds")).toHaveTextContent("3");
    expect(screen.getByTestId("stat-battles")).toHaveTextContent("5");
    expect(screen.getByTestId("stat-attacks")).toHaveTextContent("1 / 1");
    expect(screen.getByTestId("stat-luck")).toHaveTextContent("-0.9");
    expect(screen.getByRole("progressbar", { name: "Your dice pairs won" })).toHaveAttribute("aria-valuenow", "2");
  });

  it("lists every nation with its attacks, conquests, soldiers lost and dice, in standings order", () => {
    render(<StatsPanel game={game()} events={smallLog()} />);
    const rows = within(screen.getByRole("region", { name: "By nation" })).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-player"))).toEqual(["p0", "p2", "p1"]);
    expect(rows[0]).toHaveTextContent("ATTACKS 1 WON · 1 LOST · CONQUESTS 1 · SOLDIERS LOST 4 · DICE 2/7 (-0.9)");
    expect(rows[2]).toHaveTextContent("SOLDIERS LOST 2");
  });

  it("draws the human's territory per round as segmented bars, one segment per country", () => {
    render(<StatsPanel game={game()} events={smallLog()} />);
    const rounds = within(screen.getByRole("region", { name: "Your territory by round" })).getAllByRole("listitem");
    expect(rounds).toHaveLength(3);
    const bar = within(rounds[1]).getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "2");
    expect(bar).toHaveAttribute("aria-valuemax", "3");
    expect(within(rounds[1]).getAllByTestId("segment").filter((s) => s.getAttribute("data-filled") === "true")).toHaveLength(2);
  });

  it("says so when there is no event log", () => {
    render(<StatsPanel game={game()} events={[]} />);
    expect(screen.getByText("> NO STATISTICS: THE EVENT LOG IS EMPTY.")).toBeInTheDocument();
  });

  it("does the arithmetic in lib, not in the component, and uses no chart package", () => {
    const src = readFileSync("src/components/victory/StatsPanel.tsx", "utf8");
    expect(src).toContain('from "@/lib/gameStats"');
    expect(src).not.toMatch(/recharts|chart\.js|d3|victory-chart|<canvas/i);
    expect(JSON.parse(readFileSync("package.json", "utf8")).dependencies).not.toHaveProperty("recharts");
  });
});
