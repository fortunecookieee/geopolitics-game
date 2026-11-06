// @vitest-environment jsdom
import "./helpers/dom";
import { aliasGame } from "@/lib/ownerAlias";
import { act, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { standingsOf, type GameView } from "@/lib/board";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";
import { smallLog } from "./helpers/statsLog";

// Task 8.11: the real victory and defeat screen. The server is replaced by a fake fetch.

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const done = async () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

function serve(game: GameView | null, events = history(), eventsStatus = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("/events")) return eventsStatus === 200 ? json(200, { events, hasMore: false, nextAfterSeq: 0 }) : json(eventsStatus, {});
      return game ? json(200, { game }) : json(404, {});
    }),
  );
}

const finished = (status: "won" | "lost"): GameView => {
  const winner = status === "won" ? HUMAN : "p4";
  const g = makeGame({ status, isHumanTurn: false, winnerId: winner, round: 6, result: { outcome: status, winnerId: status === "won" ? HUMAN : null, winnerName: null, rounds: 6, conquests: 3, countriesConquered: [] } });
  return { ...g, countries: g.countries.map((c) => (c.code === (status === "won" ? "DE" : "EG") ? c : { ...c, ownerId: winner })) };
};

const matchMedia = (reduced: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => matchMedia(false));
afterEach(() => vi.unstubAllGlobals());

describe("WIN", () => {
  it("shows WIN, the result line, the ways onward and the pixel globe as its one animated element", async () => {
    serve(finished("won"));
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("outcome")).toHaveTextContent("WIN");
    expect(screen.getByText("> VICTORY. ALL TEN NATIONS CONQUERED IN 6 ROUNDS.")).toBeInTheDocument();
    expect(screen.getByTestId("outcome-art")).toHaveAttribute("data-kind", "globe");
    expect(screen.getAllByTestId("hero-globe")).toHaveLength(1);
    const nav = screen.getByRole("navigation", { name: "Next" });
    expect(within(nav).getByRole("link", { name: /new campaign/i })).toHaveAttribute("href", "/new-game");
    expect(within(nav).getByRole("link", { name: /my games/i })).toHaveAttribute("href", "/games");
    expect(within(nav).getByRole("link", { name: /view board/i })).toHaveAttribute("href", "/games/g1");
  });

  it("the high-score table: rank, flag, nation, owner, countries and soldiers; the winner's row is marked and so is the human's", async () => {
    serve(finished("won"));
    render(<VictoryScreen gameId="g1" />);
    await done();
    const table = screen.getByRole("table", { name: "Final standings" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["#", "Nation / owner", "Countries", "Soldiers"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveAttribute("data-player", HUMAN);
    expect(rows[0]).toHaveAttribute("data-winner");
    expect(rows[0]).toHaveTextContent("Germany"); // the human's own nation, from the game_created event
    const g0 = finished("won");
    expect(rows[0]).toHaveTextContent("Ada"); // the player keeps their own name
    expect(rows[1]).toHaveTextContent(aliasGame(g0).players.find((p) => p.id === rows[1].getAttribute("data-player"))!.name); // a rival shows an alias
    expect(rows[0]).toHaveTextContent("Winner");
    expect(rows[0]).toHaveTextContent("You");
    expect(rows[0]).toHaveTextContent("10"); // countries held
    expect(rows[0].getAttribute("style")).toContain("var(--owner-1)");
    expect(rows.at(-1)).toHaveTextContent("OUT");
    expect(rows.filter((r) => r.hasAttribute("data-winner"))).toHaveLength(1);
  });
});

describe("LOSS", () => {
  it("shows LOSS, who won, a still globe frame and the winner's row on top", async () => {
    serve(finished("lost"));
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("outcome")).toHaveTextContent("LOSS");
    expect(screen.getByText(/> DEFEAT\. .* WINS\./)).toBeInTheDocument();
    expect(screen.getByTestId("outcome-art")).toHaveAttribute("data-kind", "still");
    expect(screen.getAllByTestId("hero-globe")).toHaveLength(1);
    const rows = within(screen.getByRole("table", { name: "Final standings" })).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveAttribute("data-player", "p4");
    expect(rows[0]).toHaveAttribute("data-winner");
    const you = rows.find((r) => r.getAttribute("data-player") === HUMAN)!;
    expect(you).toHaveTextContent("You");
    expect(you).toHaveTextContent("OUT");
    expect(you).not.toHaveAttribute("data-winner");
  });
});

describe("motion", () => {
  it("under reduced motion the win is one still frame (the globe never starts its loop)", async () => {
    matchMedia(true);
    const raf = vi.spyOn(window, "requestAnimationFrame");
    serve(finished("won"));
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("hero-globe")).toBeInTheDocument();
    expect(raf).not.toHaveBeenCalled();
  });

  it("the globe is a plain 2D canvas with a still SVG under it (no WebGL, so nothing to fall back from on an iPhone)", async () => {
    serve(finished("won"));
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("hero-globe-static")).toBeInTheDocument();
    expect(readFileSync("src/components/landing/HeroGlobe.tsx", "utf8")).not.toMatch(/getContext\(\s*["']webgl/);
  });

  it("never shows two animated things at once", async () => {
    serve(finished("won"));
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(document.querySelectorAll("canvas").length).toBeLessThanOrEqual(1);
  });
});

describe("the story, when the server wrote one", () => {
  it("shows the game_over commentary", async () => {
    const events = history();
    events.push({ seq: 99, type: "game_over", round: 6, actorId: null, payload: {}, commentary: "The human player took the world.", commentarySource: "template", createdAt: "" });
    serve(finished("won"), events);
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("story")).toHaveTextContent("The human player took the world.");
  });

  it("is simply absent when there is none, and the table still shows if the events cannot be read", async () => {
    serve(finished("won"), history(), 500);
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.queryByTestId("story")).not.toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Final standings" })).getAllByRole("row")).toHaveLength(11);
  });
});

describe("the statistics", () => {
  it("are shown under the standings, from the saved events", async () => {
    serve(finished("won"), smallLog());
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("stat-rounds")).toHaveTextContent("3");
    expect(screen.getByTestId("stat-battles")).toHaveTextContent("5");
  });
});

describe("states", () => {
  it("loading first", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<VictoryScreen gameId="g1" />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
  });

  it("a game still in progress says so and offers the board", async () => {
    serve(makeGame());
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByText("> THIS CAMPAIGN IS NOT FINISHED YET.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view board/i })).toHaveAttribute("href", "/games/g1");
  });

  it("a missing game shows a fixed error with a way out; a server failure offers Retry", async () => {
    serve(null);
    const { unmount } = render(<VictoryScreen gameId="nope" />);
    await done();
    expect(screen.getByRole("alert")).toHaveTextContent("> ERROR: CAMPAIGN NOT FOUND.");
    expect(screen.getByRole("link", { name: /my games/i })).toHaveAttribute("href", "/games");
    unmount();
    vi.stubGlobal("fetch", vi.fn(async () => json(500, {})));
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(screen.getByRole("alert")).toHaveTextContent("COULD NOT REACH");
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });
});

describe("the data", () => {
  it("standings come from the real state: sorted by countries, then soldiers, no invented numbers", () => {
    const rows = standingsOf(finished("won"));
    expect(rows.map((r) => r.countries)).toEqual([...rows.map((r) => r.countries)].sort((a, b) => b - a));
    expect(rows.reduce((n, r) => n + r.countries, 0)).toBe(10);
  });

  it("the route uses the real screen, and no email, uid or token is rendered", async () => {
    const page = readFileSync("src/app/games/[id]/victory/page.tsx", "utf8");
    expect(page).toContain("<VictoryScreen");
    expect(page).not.toMatch(/PLACEHOLDER|ResultScreen/);
    serve(finished("won"));
    render(<VictoryScreen gameId="g1" />);
    await done();
    expect(document.body.textContent).not.toMatch(/@|Bearer|ownerUid/);
  });
});
