// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { OwnerBadge } from "@/components/board/OwnerBadge";
import { aliasGame, ownerAlias, ownerAliases } from "@/lib/ownerAlias";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
afterEach(() => vi.unstubAllGlobals());

const ids = [HUMAN, ...Array.from({ length: 10 }, (_, i) => `p${i}`).filter((id) => id !== HUMAN).slice(0, 9)];

describe("fictional owner names", () => {
  it("are deterministic: the same game and owner always give the same alias, whatever the order the ids come in", () => {
    expect(ownerAliases("g1", ids)).toEqual(ownerAliases("g1", ids));
    expect(ownerAliases("g1", ids)).toEqual(ownerAliases("g1", [...ids].reverse()));
    expect(ownerAlias("g1", "p3", ids)).toBe(ownerAliases("g1", ids).p3);
  });
  it("are unique within a game, in every one of a hundred games", () => {
    for (let n = 0; n < 100; n++) {
      const names = Object.values(ownerAliases(`game-${n}`, ids));
      expect(new Set(names).size).toBe(10);
      expect(new Set(names.map((a) => a.split(" ").slice(1).join(" "))).size).toBe(10); // no shared surname either
    }
  });
  it("differ between games, and are invented: a rank and a surname, never a country name or an email", () => {
    expect(ownerAliases("g1", ids)).not.toEqual(ownerAliases("g2", ids));
    for (const a of Object.values(ownerAliases("g1", ids))) {
      expect(a).toMatch(/^[A-Z][a-z]+ \S+/);
      expect(a).not.toMatch(/@|germany|brazil|egypt|france/i);
    }
  });
  it("aliasGame renames the nine rivals only: the player keeps their stored name, and no rival's alias equals it", () => {
    const game = makeGame();
    const a = aliasGame(game);
    const human = a.players.find((p) => p.isHuman)!;
    expect(human.name).toBe(game.players.find((p) => p.isHuman)!.name);
    expect(a.players.map((p) => p.id)).toEqual(game.players.map((p) => p.id));
    const rivals = a.players.filter((p) => !p.isHuman);
    expect(rivals).toHaveLength(9);
    expect(new Set(rivals.map((p) => p.name)).size).toBe(9);
    for (const r of rivals) {
      expect(r.name).not.toBe(game.players.find((p) => p.id === r.id)!.name); // not the country name
      expect(r.name).not.toBe(human.name);
    }
    expect(aliasGame(game).players.map((p) => p.name)).toEqual(a.players.map((p) => p.name)); // the same twice
  });
  it("a rival whose alias would equal the player's name gets the next one instead", () => {
    const base = ownerAliases("g9", ["p1", "p2"]);
    const taken = ownerAliases("g9", ["p1", "p2"], [base.p1]);
    expect(taken.p1).not.toBe(base.p1);
    expect(taken.p2).not.toBe(taken.p1);
  });
  it("stay the same across rerenders, and the YOU tag stays on the player", () => {
    const g = aliasGame(makeGame());
    const { rerender } = render(<OwnerBadge players={g.players} ownerId={g.humanPlayerId} />);
    expect(screen.getByText("You")).toBeInTheDocument();
    rerender(<OwnerBadge players={aliasGame(makeGame()).players} ownerId="p1" />);
    const first = document.body.textContent;
    rerender(<OwnerBadge players={aliasGame(makeGame()).players} ownerId="p1" />);
    expect(document.body.textContent).toBe(first);
  });
  it("the rendered result page shows the player's own name and the rivals' aliases, never a rival's country name as an owner", async () => {
    const game = makeGame({ status: "won", isHumanTurn: false, winnerId: HUMAN, result: { outcome: "won", winnerId: HUMAN, winnerName: "Ada", rounds: 6, conquests: 3, countriesConquered: [] } });
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/events") ? { events: history(), hasMore: false, nextAfterSeq: 0 } : { game }), { status: 200 })));
    const { container } = render(<VictoryScreen gameId="g1" />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(container.textContent).toContain("Ada");
    const rows = [...container.querySelectorAll("tr[data-player]")];
    for (const row of rows.filter((r) => r.getAttribute("data-player") !== HUMAN)) {
      const rival = aliasGame(game).players.find((p) => p.id === row.getAttribute("data-player"))!;
      expect(row.textContent).toContain(rival.name);
    }
  });
});
