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
  it("aliasGame changes only the names (and ownerName), and the same game aliased twice reads the same", () => {
    const game = makeGame();
    const a = aliasGame(game);
    expect(aliasGame(game).players.map((p) => p.name)).toEqual(a.players.map((p) => p.name));
    expect(a.players.map((p) => p.id)).toEqual(game.players.map((p) => p.id));
    expect(a.players.some((p) => p.name === "Ada")).toBe(false);
    expect(a.ownerName).toBe(a.players.find((p) => p.id === game.humanPlayerId)?.name);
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
  it("the rendered result page never shows the real name", async () => {
    const game = makeGame({ status: "won", isHumanTurn: false, winnerId: HUMAN, result: { outcome: "won", winnerId: HUMAN, winnerName: "Ada", rounds: 6, conquests: 3, countriesConquered: [] } });
    const real = game.players.map((p) => p.name);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/events") ? { events: history(), hasMore: false, nextAfterSeq: 0 } : { game }), { status: 200 })));
    const { container } = render(<VictoryScreen gameId="g1" />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    const text = container.textContent ?? "";
    expect(text).toContain(ownerAliases(game.id, game.players.map((p) => p.id))[HUMAN]);
    expect(text).not.toContain("Ada");
    expect(real).toContain("Ada");
  });
});
