// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { MyGamesScreen } from "@/components/games/MyGamesScreen";
import { buildGameSummary } from "@/services/gameView";
import { MAX_IN_PROGRESS_GAMES } from "@/services/limits";
import { UNFINISHED_LIMIT, actionOf, applyFilter, lastPlayedText, limitText, listUrl, unfinishedCount, type MyGame } from "@/lib/myGames";
import { fakeAuthService } from "./helpers/fakeAuth";

// Task 8.4: My games. The server is replaced by a fake fetch.

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/games",
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const game = (over: Partial<MyGame> = {}): MyGame => ({
  id: "g1",
  humanCountryCode: "ZA",
  humanCountryName: "South Africa",
  difficulty: "easy",
  status: "in_progress",
  round: 3,
  isYourTurn: true,
  resigned: false,
  abandoned: false,
  createdAt: "2026-10-01T10:00:00.000Z",
  updatedAt: "2026-10-01T10:00:00.000Z",
  ...over,
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
let urls: string[];
let handler: (url: string) => Response | Promise<Response>;

beforeEach(() => {
  nav.replace.mockReset();
  urls = [];
  handler = () => json(200, { games: [] });
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    urls.push(url);
    return Promise.resolve(handler(url));
  }));
});

async function open(signedIn = true) {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
  render(
    <AuthProvider service={fake.service}>
      <MyGamesScreen />
    </AuthProvider>,
  );
  act(() => fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null));
}

describe("the pure helpers", () => {
  it("the limit shown is the server's limit", () => {
    expect(UNFINISHED_LIMIT).toBe(MAX_IN_PROGRESS_GAMES);
    expect(limitText(3)).toBe("3 OF 10 CAMPAIGNS IN PROGRESS");
  });

  it("filters, counts and picks the action by status", () => {
    const list = [game({ id: "a" }), game({ id: "b", status: "won" }), game({ id: "c", status: "lost" })];
    expect(unfinishedCount(list)).toBe(1);
    expect(applyFilter(list, "in_progress").map((g) => g.id)).toEqual(["a"]);
    expect(applyFilter(list, "finished").map((g) => g.id)).toEqual(["b", "c"]);
    expect(applyFilter(list, "all")).toHaveLength(3);
    expect(actionOf(list[0])).toEqual({ label: "Resume", href: "/games/a" });
    expect(actionOf(list[1])).toEqual({ label: "View result", href: "/games/b/victory" });
  });

  it("writes 'last played' in plain steps", () => {
    const now = Date.parse("2026-10-10T12:00:00Z");
    const ago = (ms: number) => new Date(now - ms).toISOString();
    expect(lastPlayedText(ago(10_000), now)).toBe("JUST NOW");
    expect(lastPlayedText(ago(5 * 60_000), now)).toBe("5 MIN AGO");
    expect(lastPlayedText(ago(3 * 3_600_000), now)).toBe("3 H AGO");
    expect(lastPlayedText(ago(30 * 3_600_000), now)).toBe("YESTERDAY");
    expect(lastPlayedText(ago(4 * 86_400_000), now)).toBe("4 DAYS AGO");
    expect(lastPlayedText(ago(90 * 86_400_000), now)).toBe("2026-07-12");
    expect(lastPlayedText("nonsense", now)).toBe("UNKNOWN");
  });

  it("asks the server for the search and the sort", () => {
    expect(listUrl("", "newest")).toBe("/api/games?sort=newest");
    expect(listUrl("  bra ", "oldest")).toBe("/api/games?search=bra&sort=oldest");
  });
});

describe("the list a server row becomes", () => {
  it("carries the flag code and the difficulty, and no uid", () => {
    const row = buildGameSummary({
      id: "g",
      ownerUid: "SECRET-UID",
      humanCountryCode: "BR",
      humanCountryName: "Brazil",
      humanPlayerId: "p0",
      currentPlayerId: "p0",
      status: "in_progress",
      round: 2,
      result: null,
      npc: { difficulty: "hard" },
      createdAt: new Date("2026-10-01T00:00:00Z"),
      updatedAt: new Date("2026-10-02T00:00:00Z"),
    } as never);
    expect(row).toMatchObject({ humanCountryCode: "BR", difficulty: "hard", isYourTurn: true });
    expect(JSON.stringify(row)).not.toContain("SECRET-UID");
  });

  it("has a null difficulty for an old game that never recorded one", () => {
    const row = buildGameSummary({ id: "g", humanCountryCode: "BR", humanCountryName: "Brazil", humanPlayerId: "p0", currentPlayerId: "p1", status: "won", round: 9, result: null, createdAt: new Date(0), updatedAt: new Date(0) } as never);
    expect(row.difficulty).toBeNull();
    expect(row.isYourTurn).toBe(false);
  });
});

describe("access, loading and errors", () => {
  it("sends a signed-out visitor to log in and back", async () => {
    await open(false);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fgames"));
    expect(urls).toEqual([]);
  });

  it("shows a loading bar first", async () => {
    handler = () => new Promise<Response>(() => {});
    await open();
    expect(await screen.findByRole("progressbar", { name: "Loading your campaigns" })).toBeInTheDocument();
  });

  it("shows an error with Retry, and Retry loads again", async () => {
    const user = userEvent.setup();
    handler = () => json(500, {});
    await open();
    expect(await screen.findByRole("alert")).toHaveTextContent("> ERROR: COULD NOT REACH THE CAMPAIGN. TRY AGAIN.");
    handler = () => json(200, { games: [game()] });
    await user.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("South Africa")).toBeInTheDocument();
  });

  it("shows the terse empty state linking to /new-game", async () => {
    await open();
    const link = await screen.findByRole("link", { name: "> NO CAMPAIGNS YET. START ONE." });
    expect(link).toHaveAttribute("href", "/new-game");
    expect(screen.getByTestId("limit")).toHaveTextContent("0 OF 10 CAMPAIGNS IN PROGRESS");
  });
});

describe("the list", () => {
  const rows = [
    game({ id: "a", humanCountryName: "South Africa" }),
    game({ id: "b", humanCountryName: "Brazil", humanCountryCode: "BR", status: "won", difficulty: "hard", round: 12 }),
    game({ id: "c", humanCountryName: "Japan", humanCountryCode: "JP", status: "lost", difficulty: null }),
  ];

  it("shows each game with its status, difficulty, round, last played and the right action", async () => {
    handler = () => json(200, { games: rows });
    await open();
    const a = (await screen.findByText("South Africa")).closest("li")!;
    expect(within(a).getByTestId("status")).toHaveTextContent("IN PROGRESS");
    expect(within(a).getByText(/EASY · ROUND 3/)).toBeInTheDocument();
    expect(within(a).getByRole("link", { name: "Resume" })).toHaveAttribute("href", "/games/a");
    const b = screen.getByText("Brazil").closest("li")!;
    expect(within(b).getByTestId("status")).toHaveTextContent("WON");
    expect(within(b).getByRole("link", { name: "View result" })).toHaveAttribute("href", "/games/b/victory");
    expect(within(screen.getByText("Japan").closest("li")!).getByTestId("status")).toHaveTextContent("LOST");
    expect(screen.getByTestId("limit")).toHaveTextContent("1 OF 10 CAMPAIGNS IN PROGRESS");
    expect(screen.getByRole("link", { name: "New campaign" })).toHaveAttribute("href", "/new-game");
  });

  it("filters by status", async () => {
    const user = userEvent.setup();
    handler = () => json(200, { games: rows });
    await open();
    await screen.findByText("South Africa");
    const group = screen.getByRole("group", { name: "Status" });
    await user.click(within(group).getByRole("button", { name: /^Finished/ }));
    expect(screen.queryByText("South Africa")).not.toBeInTheDocument();
    expect(screen.getByText("Brazil")).toBeInTheDocument();
    expect(screen.getByText("Japan")).toBeInTheDocument();
    await user.click(within(group).getByRole("button", { name: /^In progress/ }));
    expect(screen.getByText("South Africa")).toBeInTheDocument();
    expect(screen.queryByText("Brazil")).not.toBeInTheDocument();
  });

  it("says so when the filter leaves nothing", async () => {
    const user = userEvent.setup();
    handler = () => json(200, { games: [rows[0]] });
    await open();
    await screen.findByText("South Africa");
    await user.click(within(screen.getByRole("group", { name: "Status" })).getByRole("button", { name: /^Finished/ }));
    expect(screen.getByText(/no campaigns match/i)).toBeInTheDocument();
  });

  it("sends the sort to the server and reverses on press", async () => {
    const user = userEvent.setup();
    handler = () => json(200, { games: rows });
    await open();
    await screen.findByText("South Africa");
    expect(urls.at(-1)).toBe("/api/games?sort=newest");
    await user.click(screen.getByRole("button", { name: /sort/i }));
    await waitFor(() => expect(urls.at(-1)).toBe("/api/games?sort=oldest"));
  });

  it("sends the search to the server after a short pause, and keeps the count of the whole list", async () => {
    const user = userEvent.setup();
    handler = (url) => json(200, { games: url.includes("search=bra") ? [rows[1]] : rows });
    await open();
    await screen.findByText("South Africa");
    await user.type(screen.getByLabelText(/search campaigns/i), "bra");
    await waitFor(() => expect(urls.at(-1)).toBe("/api/games?search=bra&sort=newest"));
    expect(await screen.findByText("Brazil")).toBeInTheDocument();
    expect(screen.queryByText("South Africa")).not.toBeInTheDocument();
    expect(screen.getByTestId("limit")).toHaveTextContent("1 OF 10 CAMPAIGNS IN PROGRESS");
  });

  it("sends the person's token and nothing else secret", async () => {
    handler = () => json(200, { games: rows });
    await open();
    await screen.findByText("South Africa");
    const call = vi.mocked(fetch).mock.calls[0];
    expect((call[1] as RequestInit).headers).toEqual({ Authorization: "Bearer aaa.bbb.ccc" });
  });
});
