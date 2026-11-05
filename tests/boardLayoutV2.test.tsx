// @vitest-environment jsdom
import "./helpers/dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import { PlayersPanel } from "@/components/board/PlayersPanel";
import { Theatre } from "@/components/board/Theatre";
import { FEED_COLLAPSED_KEY, resetFeedCollapsedForTests } from "@/components/board/useFeedCollapsed";
import { displayOf, homeCodes, type BoardEvent, type GameView } from "@/lib/board";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// DESIGN.md 9.35: the wider board, the BOARD picker with two groups, the info-only RIVALS list, and the collapsible event feed.

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const src = (f: string) => readFileSync(f, "utf8");

describe("the BOARD picker", () => {
  const g = makeGame();
  const render10 = (pick?: (c: string) => "valid" | "invalid" | null) => render(<Theatre game={g} display={displayOf(g)} selectable={pick} onPick={() => {}} chosen={{ from: null, to: null }} />);

  it("is one list of ten cards in two labelled groups: YOUR COUNTRIES (attack from) and ENEMY COUNTRIES (targets)", () => {
    render10();
    const list = screen.getByRole("list", { name: "Countries" });
    const labels = [...list.querySelectorAll("[data-group-label]")].map((l) => l.textContent);
    expect(labels).toEqual(["YOUR COUNTRIES (attack from) (1)", "ENEMY COUNTRIES (targets) (9)"]);
    const order = [...list.children].map((li) => li.getAttribute("data-group-label") ?? li.getAttribute("data-group"));
    expect(order).toEqual(["mine", "mine", "enemy", ...Array(9).fill("enemy")]); // label, your country, label, nine enemy countries
    expect(list.querySelectorAll('li[data-group="mine"]')).toHaveLength(1);
    expect(list.querySelectorAll('li[data-group="enemy"]')).toHaveLength(9);
    expect(list.querySelector('li[data-group="mine"]')!.getAttribute("data-owner")).toBe(HUMAN);
  });
  it("each compact card shows the flag, name, owner and soldiers", () => {
    render10();
    const za = screen.getByRole("list", { name: "Countries" }).querySelector('[data-code="ZA"]') as HTMLElement;
    expect(za.querySelector("img")).toHaveAttribute("src", "/flags/za.svg");
    expect(za).toHaveTextContent("South Africa");
    expect(within(za).getByText("1 SOLDIER")).toBeInTheDocument();
    expect(za.querySelector("[data-owner]")).not.toBeNull();
  });
  it("it is the only place to click: lit cards are buttons, the others are dimmed and disabled", () => {
    render10((code) => (code === "DE" ? "valid" : "invalid"));
    const list = screen.getByRole("list", { name: "Countries" });
    expect(within(list).getAllByRole("button")).toHaveLength(10);
    expect(within(list).getAllByRole("button").filter((b) => !(b as HTMLButtonElement).disabled)).toHaveLength(1);
  });
  it("the page lists the BOARD once and no other panel lets you pick a country", () => {
    const board = src("src/components/board/BoardScreen.tsx");
    expect(board).toContain('label="[ 02 ] Board"');
    expect(board.match(/onPick=/g)).toHaveLength(1);
  });
});

describe("RIVALS (info only)", () => {
  const g = makeGame({ npc: { difficulty: "hard", profiles: { p0: "aggressive", p1: "defensive", p2: "balanced", p4: "aggressive", p5: "balanced", p6: "defensive", p7: "aggressive", p8: "balanced", p9: "defensive" } } });
  const rivals = () => render(<PlayersPanel game={g} display={displayOf(g)} homes={homeCodes(history())} events={history()} />);

  it("lists the nine rivals as plain rows: flag, name, counts, personality badge, last move; you are not in it", () => {
    rivals();
    const list = screen.getByRole("list", { name: "Rivals" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(9);
    expect(list.querySelector(`[data-player="${HUMAN}"]`)).toBeNull();
    const first = list.querySelector('[data-player="p0"]') as HTMLElement;
    expect(within(first).getByTestId("profile")).toHaveTextContent("AGGRESSIVE");
    expect(first.textContent).toMatch(/\d+ \/ \d+/);
    expect(within(first).getByTestId("last-move")).toBeInTheDocument();
  });
  it("nothing in it can be clicked, focused or hovered: no buttons, links, tab stops or interactive styling", () => {
    const { container } = rivals();
    expect(container.querySelectorAll("button, a, [tabindex], [role=button]")).toHaveLength(0);
    const html = container.innerHTML;
    expect(html).not.toMatch(/hover:|cursor-pointer|border-l-/);
    expect(src("src/components/board/PlayersPanel.tsx")).not.toMatch(/onClick|onPick|<button|hover:|cursor-pointer/);
  });
  it("a rival with no countries is greyed out", () => {
    const out: GameView = { ...g, countries: g.countries.map((c) => (c.ownerId === "p1" ? { ...c, ownerId: "p4" } : c)) };
    render(<PlayersPanel game={out} display={displayOf(out)} homes={{}} />);
    const row = screen.getByRole("list", { name: "Rivals" }).querySelector('[data-player="p1"]') as HTMLElement;
    expect(row.className).toContain("grayscale");
    expect(row).toHaveTextContent("OUT");
  });
});

describe("BATTLE and COMMENTARY (DESIGN.md 9.40)", () => {
  const board = src("src/components/board/BoardScreen.tsx");
  const pair = board.slice(board.indexOf("BATTLE and COMMENTARY sit side by side"), board.indexOf("[ 05 ] Commentary"));
  it("sit side by side on a wide desktop in one grid, top-aligned so each is only as tall as its content", () => {
    expect(pair).toContain("lg:grid");
    expect(pair).toContain("lg:items-start");
    expect(pair).toContain('"xl:grid-cols-2" : "2xl:grid-cols-2"'); // from 1536px, or from 1280px when the event feed is folded away
    expect(pair.indexOf("[ 04 ] Battle")).toBeLessThan(pair.length);
  });
  it("stack on narrow screens as before: the wrapper vanishes (contents) and each keeps its phone order", () => {
    expect(pair).toContain("max-lg:contents");
    expect(board).toMatch(/max-lg:order-2">\s*<Section label="\[ 04 \] Battle"/);
    expect(board).toMatch(/max-lg:order-4">\s*<Section label="\[ 05 \] Commentary"/);
  });
  it("the commentary no longer grows to fill the column: no flex-1, no fixed or minimum height, only a maximum with its own scroll", () => {
    expect(board).not.toMatch(/\[ 05 \] Commentary[\s\S]{0,40}lg:flex-1|lg:flex-1">\s*<Section label="\[ 05 \]/);
    const panel = src("src/components/board/CommentaryPanel.tsx");
    expect(panel).not.toMatch(/(?<![-\w])h-(full|screen|\d)|min-h-|flex-1/);
    expect(panel).toMatch(/max-h-56[^"]*overflow-y-auto/);
  });
  it("shows exactly what it showed: the same three states (text, loading, nothing yet) and the AI tag", async () => {
    const { CommentaryPanel } = await import("@/components/board/CommentaryPanel");
    const { rerender } = render(<CommentaryPanel events={[]} names={{} as never} loading gone={false} />);
    expect(screen.getByText(/COMMENTARY LOADING/)).toBeInTheDocument();
    rerender(<CommentaryPanel events={[]} names={{} as never} loading={false} gone={false} />);
    expect(screen.getByText(/NO COMMENTARY YET/)).toBeInTheDocument();
    expect(screen.getByText("AI")).toBeInTheDocument();
  });
});

describe("the wide layout", () => {
  const board = src("src/components/board/BoardScreen.tsx");
  it("uses a wide container, a larger globe, a scrolling commentary and a fixed-height event feed", () => {
    expect(board).toContain("max-w-[1680px]");
    expect(src("src/components/board/GlobePanel.tsx")).toContain("lg:w-[64%]"); // about 60 to 65% of the middle column
    expect(src("src/components/board/CommentaryPanel.tsx")).toMatch(/max-h-56[^"]*overflow-y-auto/);
    expect(src("src/components/board/EventFeed.tsx")).toMatch(/lg:h-\[clamp\(20rem,calc\(100dvh-20rem\),64rem\)\][^"]*overflow-y-auto|overflow-y-auto[^"]*lg:h-\[clamp\(20rem,calc\(100dvh-20rem\),64rem\)\]/);
  });
  it("puts the command, the board picker and the rivals in the left column, in that order", () => {
    const left = board.slice(board.indexOf("[ 00 ] Command"), board.indexOf("[ 06 ] Globe"));
    expect(left.indexOf("[ 02 ] Board")).toBeGreaterThan(0);
    expect(left.indexOf("[ 01 ] Rivals (info only)")).toBeGreaterThan(left.indexOf("[ 02 ] Board"));
  });
});

// ---------------------------------------------------------------- the collapsible event feed

let game: GameView;
let log: BoardEvent[];
beforeEach(() => {
  window.localStorage.clear();
  resetFeedCollapsedForTests();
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
      return new Response("{}", { status: 500 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open() {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
  render(
    <AuthProvider service={fake.service}>
      <BoardScreen gameId="g1" />
    </AuthProvider>,
  );
  await act(async () => {
    fake.announce({ uid: "u", displayName: "Ada" } as never);
    await new Promise((r) => setTimeout(r, 30));
  });
}

describe("the collapsible event feed", () => {
  it("is expanded by default, with a toggle that is a 44px keyboard-reachable button with aria-expanded", async () => {
    await open();
    const toggle = screen.getByTestId("feed-toggle");
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle.className).toContain("min-h-11");
    expect(toggle.className).toContain("min-w-11");
    expect(screen.queryByTestId("feed-bar")).not.toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Events" })).toBeInTheDocument();
  });
  it("collapses to a slim bar labelled EVENT FEED with a count of new lines, and expands again; the centre column grows", async () => {
    await open();
    fireEvent.click(screen.getByTestId("feed-toggle"));
    const bar = screen.getByTestId("feed-bar");
    expect(bar).toHaveAttribute("aria-expanded", "false");
    expect(bar).toHaveTextContent(/event feed/i);
    expect(bar.className).toContain("w-14"); // 56px: slim, and at least 44px to hit
    expect(screen.getByTestId("feed-new")).toHaveTextContent("0");
    const grid = document.querySelector("[class*='lg:grid-cols-']")!;
    expect(grid.className).toContain("lg:grid-cols-[18rem_minmax(0,1fr)_3.5rem]"); // the middle column takes the freed space
    fireEvent.click(bar);
    expect(screen.queryByTestId("feed-bar")).not.toBeInTheDocument();
    expect(screen.getByTestId("feed-toggle")).toHaveAttribute("aria-expanded", "true");
    expect(document.querySelector("[class*='lg:grid-cols-']")!.className).toContain("_18rem]");
  });
  it("remembers the choice in localStorage, and starts collapsed when it was saved collapsed", async () => {
    await open();
    fireEvent.click(screen.getByTestId("feed-toggle"));
    expect(window.localStorage.getItem(FEED_COLLAPSED_KEY)).toBe("1");
    fireEvent.click(screen.getByTestId("feed-bar"));
    expect(window.localStorage.getItem(FEED_COLLAPSED_KEY)).toBe("0");
  });
  it("starts collapsed when the saved choice says so", async () => {
    window.localStorage.setItem(FEED_COLLAPSED_KEY, "1");
    await open();
    expect(screen.getByTestId("feed-bar")).toBeInTheDocument();
  });
  it("still works when localStorage is blocked: the toggle changes for this visit and nothing throws", async () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await open();
    fireEvent.click(screen.getByTestId("feed-toggle"));
    expect(screen.getByTestId("feed-bar")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("feed-bar"));
    expect(screen.getByTestId("feed-toggle")).toBeInTheDocument();
    get.mockRestore();
    set.mockRestore();
  });
  it("respects reduced motion: no transition or animation in the toggle or the bar", () => {
    const code = src("src/components/board/BoardScreen.tsx") + src("src/components/board/EventFeed.tsx");
    expect(code).not.toMatch(/animate-|transition-|duration-/);
  });
  it("the toggle is hidden on phones (the section is already collapsible there)", () => {
    expect(src("src/components/board/EventFeed.tsx")).toContain("max-lg:hidden");
    expect(src("src/components/board/BoardScreen.tsx")).toMatch(/hidden[^"]*lg:flex/);
  });
});
