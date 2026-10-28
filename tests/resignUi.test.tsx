// @vitest-environment jsdom
import "./helpers/dom";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { ResignControl } from "@/components/board/ResignControl";
import { BoardScreen } from "@/components/board/BoardScreen";
import { MyGamesScreen } from "@/components/games/MyGamesScreen";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { describeEvent, namesOf, resultLine, type GameView } from "@/lib/board";
import { actionOf, statusLabel } from "@/lib/myGames";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// Task 8.13: resign. The server is a fake fetch; the control only sends the revision.

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: nav.replace, push: nav.push }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const resignedGame = (): GameView =>
  makeGame({ status: "lost", isHumanTurn: false, winnerId: null, result: { outcome: "lost", winnerId: null, winnerName: null, rounds: 2, conquests: 0, countriesConquered: [], resigned: true } });

beforeEach(() => {
  nav.push.mockReset();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("ResignControl: the confirm step", () => {
  it("sends nothing on the first tap; Cancel has focus; Cancel backs out; Confirm sends once", async () => {
    const onConfirm = vi.fn().mockResolvedValue({ ok: true });
    render(<ResignControl onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: /resign/i }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("> RESIGN THIS CAMPAIGN? THIS CANNOT BE UNDONE.");
    expect(screen.getByRole("button", { name: /cancel/i })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Confirm resign" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /resign/i }));
    const confirm = screen.getByRole("button", { name: /confirm resign/i });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows a fixed error and unlocks when the server refuses", async () => {
    const onConfirm = vi.fn().mockResolvedValue({ ok: false, failure: "stale" });
    render(<ResignControl onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: /resign/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm resign/i }));
    expect(await screen.findByText("> STATE WAS OUT OF DATE. RELOADED.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /confirm resign/i }));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("shows the reason instead of a button when it cannot be done", () => {
    render(<ResignControl onConfirm={vi.fn()} blocked="> SETTLE THE CONQUEST BEFORE RESIGNING." />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("> SETTLE THE CONQUEST BEFORE RESIGNING.")).toBeInTheDocument();
  });
});

describe("the board", () => {
  const open = async (signedIn: boolean, game = makeGame(), own = ["g1"]) => {
    const posts: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          posts.push({ url, body: JSON.parse(String(init.body)) });
          return json(200, { game: resignedGame(), events: [], revision: 6, moreNpcTurns: false });
        }
        if (url === "/api/games") return json(200, { games: own.map((id) => ({ id })) });
        if (url.startsWith("/api/games/g1/events")) return json(200, { events: history(), hasMore: false, nextAfterSeq: 3 });
        return json(200, { game });
      }),
    );
    const fake = fakeAuthService();
    fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
    render(
      <AuthProvider service={fake.service}>
        <BoardScreen gameId="g1" />
      </AuthProvider>,
    );
    await act(async () => {
      fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null);
      await new Promise((r) => setTimeout(r, 20));
    });
    return posts;
  };

  it("the owner can resign with two taps; the request is POST /resign with the revision and nothing else; then the result page opens", async () => {
    const posts = await open(true);
    fireEvent.click(screen.getByRole("button", { name: /^> resign$/i }));
    expect(posts).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /confirm resign/i }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/games/g1/victory"));
    expect(posts).toEqual([{ url: "/api/games/g1/resign", body: { revision: 5 } }]);
  });

  it("a spectator and a signed-out visitor have no resign control", async () => {
    await open(false);
    expect(screen.queryByRole("button", { name: /resign/i })).not.toBeInTheDocument();
  });

  it("it is replaced by a reason while a conquest waits to be settled", async () => {
    await open(true, makeGame({ conquestPending: true, activeAttack: { attackerCode: "ZA", defenderCode: "BR" } }));
    expect(screen.queryByRole("button", { name: /resign/i })).not.toBeInTheDocument();
    expect(screen.getByText("> SETTLE THE CONQUEST BEFORE RESIGNING.")).toBeInTheDocument();
  });

  it("a finished game has no resign control", async () => {
    await open(true, resignedGame());
    expect(screen.queryByRole("button", { name: /resign/i })).not.toBeInTheDocument();
    expect(screen.getByText("> CAMPAIGN RESIGNED. YOUR NATION STOOD DOWN.")).toBeInTheDocument();
  });
});

describe("how a resigned game reads", () => {
  it("the result line, the feed line, the My games label and the action", () => {
    expect(resultLine(resignedGame())).toBe("> CAMPAIGN RESIGNED. YOUR NATION STOOD DOWN.");
    expect(describeEvent({ seq: 1, type: "player_resigned", round: 2, actorId: HUMAN, payload: {}, createdAt: "" }, namesOf(makeGame()))).toMatch(/RESIGNS$/);
    expect(statusLabel({ status: "lost", resigned: true })).toBe("RESIGNED");
    expect(statusLabel({ status: "lost", resigned: false })).toBe("LOST");
    expect(actionOf({ id: "g", status: "lost" }).label).toBe("View result");
  });

  it("the victory screen says RESIGNED, marks no winner, and still shows the standings", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("/events") ? json(200, { events: history(), hasMore: false, nextAfterSeq: 3 }) : json(200, { game: resignedGame() }))));
    render(<VictoryScreen gameId="g1" />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(screen.getByTestId("outcome")).toHaveTextContent("RESIGNED");
    const rows = within(screen.getByRole("table", { name: "Final standings" })).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(10);
    expect(rows.some((r) => r.hasAttribute("data-winner"))).toBe(false);
  });
});

describe("My games", () => {
  const rows = [
    { id: "a", humanCountryCode: "ZA", humanCountryName: "South Africa", difficulty: "easy", status: "in_progress", round: 3, isYourTurn: true, result: null, createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z" },
    { id: "b", humanCountryCode: "BR", humanCountryName: "Brazil", difficulty: "hard", status: "lost", round: 4, isYourTurn: false, result: { resigned: true }, createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z" },
  ];
  it("shows RESIGNED for a resigned game, offers Resign only on in-progress rows, and resigning reads the revision, posts it, and reloads the list", async () => {
    let list = rows;
    const posts: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          posts.push(`${url} ${init.body}`);
          list = [{ ...rows[0], status: "lost", result: { resigned: true } }, rows[1]];
          return json(200, { game: resignedGame(), events: [], revision: 6, moreNpcTurns: false });
        }
        if (url === "/api/games/a") return json(200, { game: makeGame({ id: "a", revision: 11 }) });
        return json(200, { games: list });
      }),
    );
    const fake = fakeAuthService();
    fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
    render(
      <AuthProvider service={fake.service}>
        <MyGamesScreen />
      </AuthProvider>,
    );
    act(() => fake.announce({ uid: "u", displayName: "Ada" } as never));
    const brazil = (await screen.findByText("Brazil")).closest("li")!;
    expect(within(brazil).getByTestId("status")).toHaveTextContent("RESIGNED");
    expect(within(brazil).queryByRole("button", { name: /resign/i })).not.toBeInTheDocument();
    expect(screen.getByTestId("limit")).toHaveTextContent("1 OF 10 CAMPAIGNS IN PROGRESS");
    const user = userEvent.setup();
    const south = screen.getByText("South Africa").closest("li")!;
    await user.click(within(south).getByRole("button", { name: /^> resign$/i }));
    expect(posts).toEqual([]);
    await user.click(within(south).getByRole("button", { name: /confirm resign/i }));
    await waitFor(() => expect(posts).toEqual(['/api/games/a/resign {"revision":11}']));
    await waitFor(() => expect(screen.getByTestId("limit")).toHaveTextContent("0 OF 10 CAMPAIGNS IN PROGRESS"));
    expect(within(screen.getByText("South Africa").closest("li")!).getByTestId("status")).toHaveTextContent("RESIGNED");
  });
});
