// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlayersPanel } from "@/components/board/PlayersPanel";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { PROFILE_LABELS, displayOf, homeCodes, profileOf, type GameView } from "@/lib/board";
import { buildGameView } from "@/services/gameView";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";
import { newGame } from "./helpers/games";

// Feature 9: each rival's personality label, from the public game view only.

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const withProfiles = (over: Partial<GameView> = {}): GameView =>
  makeGame({ npc: { difficulty: "normal", profiles: { p0: "aggressive", p1: "defensive", p2: "balanced", p4: "aggressive", p5: "balanced", p6: "defensive", p7: "aggressive", p8: "balanced", p9: "defensive" } }, ...over });

describe("profileOf", () => {
  it("gives the label for a rival, nothing for the human, and nothing when the game has no profiles", () => {
    const g = withProfiles();
    expect(profileOf(g, "p0")).toBe("AGGRESSIVE");
    expect(profileOf(g, "p1")).toBe("DEFENSIVE");
    expect(profileOf(g, "p2")).toBe("BALANCED");
    expect(profileOf(g, HUMAN)).toBeNull();
    expect(profileOf(g, "nobody")).toBeNull();
    expect(profileOf(makeGame(), "p0")).toBeNull();
    expect(profileOf(makeGame({ npc: null }), "p0")).toBeNull();
    expect(profileOf(withProfiles({ npc: { difficulty: "normal", profiles: { p0: "wild" } } }), "p0")).toBeNull();
  });
  it("only ever knows the three labels", () => {
    expect(Object.values(PROFILE_LABELS).sort()).toEqual(["AGGRESSIVE", "BALANCED", "DEFENSIVE"]);
  });
});

describe("PLAYERS panel", () => {
  it("shows a small tag for each of the nine rivals and none for the human", () => {
    const g = withProfiles();
    render(<PlayersPanel game={g} display={displayOf(g)} homes={homeCodes(history())} />);
    const rows = screen.getAllByRole("listitem");
    expect(screen.getAllByTestId("profile")).toHaveLength(9);
    expect(within(rows.find((r) => r.getAttribute("data-player") === "p0")!).getByTestId("profile")).toHaveTextContent("AGGRESSIVE");
    expect(rows.find((r) => r.getAttribute("data-player") === HUMAN)).toBeUndefined(); // the human is not in the rivals list, so has no tag
    expect(rows).toHaveLength(9);
  });
  it("shows no tags for an older game without profiles", () => {
    const g = makeGame();
    render(<PlayersPanel game={g} display={displayOf(g)} homes={{}} />);
    expect(screen.queryByTestId("profile")).not.toBeInTheDocument();
  });
});

describe("victory standings", () => {
  beforeEach(() => vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })));
  afterEach(() => vi.unstubAllGlobals());
  it("tags the rivals' rows with their personality", async () => {
    const g = withProfiles({ status: "lost", isHumanTurn: false, winnerId: "p4" });
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("/events") ? json({ events: history(), hasMore: false, nextAfterSeq: 0 }) : json({ game: g }))));
    render(<VictoryScreen gameId="g1" />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    const rows = within(screen.getByRole("table", { name: "Final standings" })).getAllByRole("row").slice(1);
    expect(rows.flatMap((r) => within(r).queryAllByTestId("profile"))).toHaveLength(9);
    const winner = rows.find((r) => r.getAttribute("data-player") === "p4")!;
    expect(winner).toHaveTextContent("AGGRESSIVE");
  });
});

describe("what is public", () => {
  it("the game view already carried the labels and the difficulty; only those words are in it, never the numbers behind them", () => {
    const view = JSON.stringify(
      buildGameView(
        {
          id: "g",
          ownerUid: "SECRET",
          ownerName: "Ada",
          humanPlayerId: "p3",
          npc: { difficulty: "hard", profiles: { p0: "aggressive" } },
          revision: 1,
          lastSeq: 1,
          result: null,
          createdAt: new Date(0),
          updatedAt: new Date(0),
        } as never,
        newGame(),
      ),
    );
    expect(view).toContain('"profiles":{"p0":"aggressive"}');
    expect(view).not.toMatch(/attackThreshold|minWinChance|winWeight|riskWeight|SECRET/);
  });
  it("the screens read only the label helper, with no strategy numbers imported", () => {
    for (const f of ["src/components/board/PlayersPanel.tsx", "src/components/victory/VictoryScreen.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/npcSettings|NPC_PROFILES|attackThreshold/);
    }
  });
});
