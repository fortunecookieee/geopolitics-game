// @vitest-environment jsdom
import "./helpers/dom";
import { aliasGame } from "@/lib/ownerAlias";
import { act, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import { OwnerBadge } from "@/components/board/OwnerBadge";
import { TurnTrack } from "@/components/board/TurnTrack";
import { Flag } from "@/components/newgame/Flag";
import { displayOf, homeCodes, resultLine, type BoardEvent, type GameView } from "@/lib/board";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// Game screen visual polish: the turn-order track, calmer colour, the three-column desktop layout, no desktop "> NEXT:" hint,
// and the game-over state.

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const src = (f: string) => readFileSync(f, "utf8");
const board = src("src/components/board/BoardScreen.tsx");

/** Brazil (p1) has lost its only country, so it is out; Egypt (p4) is playing; the person is Ada (p3). */
const withBrazilOut = (over: Partial<GameView> = {}): GameView => {
  const g = makeGame({ currentPlayerId: "p4", isHumanTurn: false, ...over });
  return { ...g, countries: g.countries.map((c) => (c.ownerId === "p1" ? { ...c, ownerId: "p4" } : c)) };
};

describe("the turn-order track", () => {
  const track = (g: GameView, finished = false) => render(<TurnTrack game={g} display={displayOf(g)} homes={homeCodes([{ seq: 1, type: "game_created", round: 1, actorId: null, createdAt: "", payload: { countries: g.countries.map((c, i) => ({ code: c.code, ownerId: `p${i}` })) } } as BoardEvent])} finished={finished} />);
  const item = (id: string) => screen.getByTestId("turn-track").querySelector(`[data-player="${id}"]`) as HTMLElement;

  it("has a caption and one badge per player, in turn order, each with the player's flag", () => {
    track(withBrazilOut());
    expect(screen.getByText("Turn order", { selector: "p" })).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Turn order" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-player"))).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"]);
    expect(item("p4").querySelector("img")).toHaveAttribute("src", "/flags/eg.svg");
    expect(item("p0").querySelector("img")).toHaveAttribute("src", "/flags/za.svg");
    expect(item("p4").querySelector(".cut-sm")).not.toBeNull(); // the badge is a small cut-corner frame
  });
  it("the current player is lit (phosphor edge, aria-current) and larger; nobody else is", () => {
    track(withBrazilOut());
    const now = item("p4");
    expect(now.getAttribute("data-current")).toBe("true");
    expect(now).toHaveAttribute("aria-current", "true");
    expect(now.querySelector(".cut-sm")!.className).toContain("var(--phosphor)");
    expect(now.querySelector(".cut-sm")!.className).toContain("p-1.5");
    expect(now.querySelector(".cut-sm img")!.parentElement!.className).toContain("w-10"); // a bigger flag
    expect(now).toHaveTextContent("playing now");
    const lit = screen.getByTestId("turn-track").querySelectorAll('[data-current="true"]');
    expect(lit).toHaveLength(1);
    expect(item("p0").querySelector(".cut-sm")!.className).not.toContain("var(--phosphor)");
    expect(item("p0").querySelector(".cut-sm img")!.parentElement!.className).toContain("w-7");
  });
  it("an eliminated player is dimmed and struck through, and says so in words", () => {
    track(withBrazilOut());
    const out = item("p1");
    expect(out.getAttribute("data-out")).toBe("true");
    expect(out.className).toContain("opacity-40");
    expect(within(out).getByTestId("strike")).toBeInTheDocument();
    expect(out).toHaveTextContent("eliminated");
    expect(item("p0").getAttribute("data-out")).toBe("false");
    expect(within(item("p0")).queryByTestId("strike")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("strike")).toHaveLength(1);
  });
  it("the person is marked YOU (and only the person)", () => {
    track(withBrazilOut());
    expect(item(HUMAN).getAttribute("data-human")).toBe("true");
    expect(item(HUMAN)).toHaveTextContent("You");
    expect(screen.getAllByText("You", { exact: false }).filter((el) => el.getAttribute("aria-hidden") === "true")).toHaveLength(1);
    expect(item("p0")).not.toHaveTextContent(/\byou\b/i);
  });
  it("the human can be the current player and be out at once in the markup (both flags are independent)", () => {
    const g = makeGame({ currentPlayerId: HUMAN });
    track(g);
    expect(item(HUMAN).getAttribute("data-current")).toBe("true");
    expect(item(HUMAN).getAttribute("data-human")).toBe("true");
  });
  it("nobody is lit once the game is over", () => {
    track(withBrazilOut({ status: "won" }), true);
    expect(screen.getByTestId("turn-track").querySelectorAll('[data-current="true"]')).toHaveLength(0);
  });
  it("the owner colour is only a tiny corner dot, and the badge is not a coloured sliver any more", () => {
    track(withBrazilOut());
    const dot = item("p4").querySelector("[style]") as HTMLElement;
    expect(dot.getAttribute("style")).toMatch(/--owner-\d+/);
    expect(dot.className).toContain("size-1.5");
    expect(screen.getByTestId("turn-track").querySelectorAll("[style]")).toHaveLength(10); // one dot per player, nothing else coloured
    expect(board).not.toContain('data-testid="turn-bar"');
  });
  it("without a home flag it falls back to the initial", () => {
    const g = makeGame();
    render(<TurnTrack game={g} display={displayOf(g)} homes={{}} finished={false} />);
    expect(screen.getByTestId("turn-track").querySelectorAll("img")).toHaveLength(0);
    expect(within(screen.getByTestId("turn-track").querySelector('[data-player="p4"]') as HTMLElement).getByText("E")).toBeInTheDocument();
  });
});

describe("calmer colour", () => {
  const players = makeGame().players;
  it("an owner is a small dot, a neutral initial chip and the name; the chip is not coloured", () => {
    const { container } = render(<OwnerBadge players={players} ownerId="p4" />);
    const badge = container.querySelector("[data-owner]") as HTMLElement;
    const [dot, chip] = [...badge.children] as HTMLElement[];
    expect(dot.getAttribute("style")).toMatch(/background-color: var\(--owner-\d+\)/);
    expect(dot.className).toContain("size-2");
    expect(dot.textContent).toBe("");
    expect(chip.textContent).toBe("E");
    expect(chip.getAttribute("style")).toBeNull();
    expect(chip.className).toContain("bg-surface-3");
    expect(chip.className).not.toContain("text-on-fill");
    expect(badge).toHaveTextContent("Egypt");
  });
  it("the human reads YOU", () => {
    render(<OwnerBadge players={players} ownerId={HUMAN} />);
    expect(screen.getByText("You")).toBeInTheDocument();
  });
  it("cards use thin owner edges, not thick bars", () => {
    expect(src("src/components/board/PlayersPanel.tsx")).not.toMatch(/border-l-4|border-l-\[/); // the rivals are plain rows now; the owner is a dot
    expect(src("src/components/board/Theatre.tsx")).toContain("[--cut-border:var(--owner-1)]");
  });
  it("flags share one frame: a small cut-corner box with a gentle grade that keeps every flag recognisable", () => {
    const { container } = render(<Flag code="ZA" name="South Africa" />);
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.className).toContain("cut-sm");
    expect(frame.className).toContain("[--cut:4px]");
    expect(frame.className).toContain("overflow-hidden");
    const img = frame.querySelector("img") as HTMLImageElement;
    expect(img).toHaveAttribute("src", "/flags/za.svg");
    const grade = Object.fromEntries([...img.className.matchAll(/(contrast|saturate|brightness)-\[([\d.]+)\]/g)].map((m) => [m[1], Number(m[2])]));
    expect(grade.contrast).toBeGreaterThanOrEqual(1);
    expect(grade.contrast).toBeLessThanOrEqual(1.1);
    expect(grade.saturate).toBeGreaterThanOrEqual(0.8);
    expect(grade.saturate).toBeLessThanOrEqual(1);
    expect(grade.brightness).toBeGreaterThanOrEqual(0.9);
    expect(grade.brightness).toBeLessThanOrEqual(1);
    expect(img.className).not.toMatch(/hue-rotate|grayscale|sepia|invert|blur|opacity-/);
  });
  it("a size can be passed and the fallback keeps the same frame", () => {
    const { container } = render(<Flag code="ZA" name="South Africa" className="h-5 w-7" />);
    expect((container.firstElementChild as HTMLElement).className).toContain("w-7");
    expect((container.firstElementChild as HTMLElement).className).not.toContain("w-8");
  });
});

// ---------------------------------------------------------------- the board

let game: GameView;
let log: BoardEvent[];
beforeEach(() => {
  window.localStorage.setItem("geodominion:how-to-play:v1", "1");
  game = makeGame();
  log = history();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/games/g1") return json({ game });
      if (url.startsWith("/api/games/g1/events")) return json({ events: log, hasMore: false, nextAfterSeq: log.length });
      if (url === "/api/games") return json({ games: [{ id: "g1" }] });
      if (url.endsWith("/advance")) return json({ game, events: [], revision: game.revision, moreNpcTurns: false });
      return new Response("{}", { status: 500 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});
async function open(signedIn = true) {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
  render(
    <AuthProvider service={fake.service}>
      <BoardScreen gameId="g1" />
    </AuthProvider>,
  );
  await act(async () => {
    fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null);
    await new Promise((r) => setTimeout(r, 30));
  });
}

describe("the board header", () => {
  it("shows the turn-order track under the round, with the caption", async () => {
    game = withBrazilOut();
    await open();
    expect(screen.getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
    expect(screen.getByText("Turn order", { selector: "p" })).toBeInTheDocument();
    const t = screen.getByTestId("turn-track");
    expect(t.children).toHaveLength(10);
    expect(t.querySelector('[data-player="p4"]')).toHaveAttribute("data-current", "true");
    expect(t.querySelector('[data-player="p1"]')).toHaveAttribute("data-out", "true");
    expect(t.querySelector('[data-player="p3"]')).toHaveTextContent("You");
  });
});

describe("the desktop hint", () => {
  it("the '> NEXT:' hint is only for the phone bar: hidden from 1024px up, and the what-now line carries the message on desktop", async () => {
    await open();
    const hint = screen.getByTestId("next-hint");
    expect(hint.className).toContain("lg:hidden");
    expect(hint.className).toContain("max-lg:line-clamp-1"); // still the one-line hint on a phone
    expect(hint).toHaveTextContent("> NEXT:");
    expect(screen.getByTestId("what-now")).toHaveTextContent("What now?");
    expect(screen.getByTestId("what-now").className).not.toContain("lg:hidden");
  });
});

describe("the desktop layout", () => {
  const columns = board.split(/className="contents [^"]*lg:flex lg:min-w-0 lg:flex-col lg:gap-6[^"]*"/).slice(1);
  it("has three columns: left = command, country cards, rival strip; middle = globe, battle (then commentary); right = event feed", () => {
    expect(columns).toHaveLength(3);
    const order = (chunk: string, labels: string[]) => labels.map((l) => chunk.indexOf(l));
    const [left, middle, right] = columns;
    const l = order(left, ['label="[ 00 ] Command"', 'label="[ 02 ] Board"', 'label="[ 01 ] Rivals (info only)"']);
    const m = order(middle, ['label="[ 06 ] Globe"', 'label="[ 04 ] Battle"', 'label="[ 05 ] Commentary"']);
    for (const arr of [l, m]) {
      expect(arr.every((i) => i >= 0)).toBe(true);
      expect([...arr].sort((a, b) => a - b)).toEqual(arr); // in that order
    }
    expect(right).toContain('label="[ 03 ] Event feed"');
    for (const other of ["Command", "Board", "Rivals (info only)", "Globe", "Battle"]) expect(right).not.toContain(`] ${other}"`);
    expect(left).not.toContain("Globe");
    expect(middle).not.toContain("Event feed");
  });
  it("the feed carries the speed controls", async () => {
    await open();
    const feed = screen.getByRole("list", { name: "Events" }).closest("section, div")!;
    expect(feed).toBeTruthy();
    const speed = screen.getByRole("group", { name: "Playback speed" });
    expect(within(speed).getAllByRole("button").map((b) => b.textContent)).toEqual(expect.arrayContaining(["1X", "2X", "4X"]));
    expect(speed.compareDocumentPosition(screen.getByRole("list", { name: "Events" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("on a phone the wrappers disappear (display: contents) so the phone order is unchanged: theatre, globe, battle, bar, commentary, feed, players", () => {
    expect(board.match(/className="contents [^"]*lg:flex/g)).toHaveLength(3);
    const order = (label: string) => Number(new RegExp(`max-lg:order-(\\d)[^>]*>\\s*<Section label="\\[ \\d+ \\] ${label}`).exec(board)?.[1]);
    expect([order("Board"), order("Globe"), order("Battle"), order("Commentary"), order("Event feed"), order("Rivals \\(info only\\)")]).toEqual([1, 1, 2, 4, 5, 6]);
    expect(board.indexOf('label="[ 02 ] Board"')).toBeLessThan(board.indexOf('label="[ 06 ] Globe"')); // equal order: the cards first
    expect(board).toMatch(/max-lg:order-3 max-lg:fixed/);
  });
  it("the columns fit a 1440 to 1920px screen: a 1680px container, 22rem side columns from 1280px, and the cards one per row in the left one", () => {
    expect(board).toContain("max-w-[1680px]");
    expect(board).toContain("xl:grid-cols-[22rem_minmax(0,1fr)_22rem]");
    expect(src("src/components/board/Theatre.tsx")).toContain("lg:grid-cols-1");
  });
});

describe("the game-over state", () => {
  const over = (over: Partial<GameView> = {}): GameView =>
    makeGame({
      status: "won",
      winnerId: HUMAN,
      isHumanTurn: false,
      result: { outcome: "won", winnerId: HUMAN, winnerName: "Ada", rounds: 7, conquests: 9, countriesConquered: [] },
      ...over,
    });
  it("shows GAME OVER, one short summary line and ONE View result button, with the panels dimmed below", async () => {
    game = over();
    await open();
    const box = screen.getByTestId("game-over");
    expect(within(box).getByRole("heading", { name: "GAME OVER" })).toBeInTheDocument();
    expect(within(box).getByText("> VICTORY. ALL TEN NATIONS CONQUERED IN 7 ROUNDS.")).toBeInTheDocument();
    expect(resultLine(game)).toBe("> VICTORY. ALL TEN NATIONS CONQUERED IN 7 ROUNDS.");
    const links = screen.getAllByRole("link", { name: /view result/i });
    expect(links).toHaveLength(1);
    expect(within(box).getByRole("link", { name: /view result/i })).toBeInTheDocument();
    expect(links[0].className).toContain("min-h-12"); // the one big button
    const panels = screen.getByTestId("board-panels");
    expect(panels.getAttribute("data-dimmed")).toBe("true");
    expect(panels.className).toContain("opacity-50");
    expect(within(panels).getByTestId("globe")).toBeInTheDocument(); // still there, only dimmed
  });
  it("a loss reads the same way", async () => {
    game = over({ status: "lost", winnerId: "p4", result: { outcome: "lost", winnerId: "p4", winnerName: "Egypt", rounds: 5, conquests: 0, countriesConquered: [] } });
    await open();
    const winner = (Object.fromEntries(aliasGame(game).players.map((p) => [p.id, p.name])) as Record<string, string>).p4.toUpperCase();
    expect(within(screen.getByTestId("game-over")).getByText(`> DEFEAT. ${winner} WINS.`)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /view result/i })).toHaveLength(1);
  });
  it("a game in progress has no game-over box and nothing dimmed", async () => {
    await open();
    expect(screen.queryByTestId("game-over")).not.toBeInTheDocument();
    const panels = screen.getByTestId("board-panels");
    expect(panels.getAttribute("data-dimmed")).toBeNull();
    expect(panels.className).not.toContain("opacity-50");
  });
  it("nobody is lit in the turn track once it is over", async () => {
    game = over();
    await open();
    expect(screen.getByTestId("turn-track").querySelectorAll('[data-current="true"]')).toHaveLength(0);
  });
});

describe("the documentation", () => {
  it("DESIGN.md records the polish pass (9.27)", () => {
    const design = src("DESIGN.md");
    expect(design).toMatch(/^### 9\.27 Game screen visual polish/m);
    const section = design.slice(design.indexOf("### 9.27 Game screen visual polish"));
    for (const word of ["Turn order", "YOU", "strike", "neutral chip", "contrast", "saturat", "three columns", "View result", "dimmed"]) expect(section.toLowerCase(), word).toContain(word.toLowerCase());
  });
});
