// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import type { BoardEvent, GameView } from "@/lib/board";
import { LIVE_MAX_MS, LIVE_MIN_MS, nextDelay } from "@/lib/live";
import { history, makeGame, npcOutcome } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// Feature 10: live viewing. A spectator's page polls the two public GET routes; the owner's page does not.

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let server: { game: GameView; events: BoardEvent[]; own: string[]; failing: boolean };
let calls: { method: string; url: string }[];
const gameGets = () => calls.filter((c) => c.url === "/api/games/g1").length;
const eventGets = () => calls.filter((c) => c.url.startsWith("/api/games/g1/events")).length;
const mutating = () => calls.filter((c) => c.method !== "GET");

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  server = { game: makeGame({ currentPlayerId: "p4", isHumanTurn: false }), events: history(), own: [], failing: false };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", url });
      if (url === "/api/games") return json(200, { games: server.own.map((id) => ({ id })) });
      if (server.failing && url.startsWith("/api/games/g1")) return json(500, {});
      if (url === "/api/games/g1") return json(200, { game: server.game });
      if (url.startsWith("/api/games/g1/events")) {
        const after = Number(new URL(url, "http://x").searchParams.get("after"));
        return json(200, { events: server.events.filter((e) => e.seq > after), hasMore: false, nextAfterSeq: server.events.length });
      }
      return json(404, {});
    }),
  );
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

async function open(signedIn = false) {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
  render(
    <AuthProvider service={fake.service}>
      <BoardScreen gameId="g1" />
    </AuthProvider>,
  );
  await act(async () => {
    fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null);
    await vi.advanceTimersByTimeAsync(0);
  });
}
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const steps = async (n: number, ms: number) => {
  for (let i = 0; i < n; i++) await settle(ms);
};
const setHidden = async (hidden: boolean) => {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
  });
};
/** The server moves on: Egypt attacks and conquers Japan, then it is the human's turn. */
const moveOn = () => {
  const out = npcOutcome();
  server.game = out.game;
  server.events = [...history(), ...out.events];
};

describe("the waiting times", () => {
  it("start at 3 s, double while idle or failing up to 30 s, and go back to 3 s after a change", () => {
    expect([LIVE_MIN_MS, LIVE_MAX_MS]).toEqual([3000, 30000]);
    let d = LIVE_MIN_MS;
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) seen.push((d = nextDelay(d, "same")));
    expect(seen).toEqual([6000, 12000, 24000, 30000, 30000, 30000]);
    expect(nextDelay(24000, "error")).toBe(30000);
    expect(nextDelay(6000, "error")).toBe(12000);
    expect(nextDelay(30000, "changed")).toBe(3000);
  });
});

describe("a spectator", () => {
  it("can open the link without signing in, sees LIVE, and asks nothing but GETs", async () => {
    await open(false);
    await settle(100);
    expect(screen.getByText("Spectating")).toBeInTheDocument();
    expect(screen.getByTestId("live")).toHaveTextContent("Live");
    await settle(60_000);
    expect(mutating()).toEqual([]);
  });

  it("sees new events arrive on their own, played back through the existing feed, ending on the server's state", async () => {
    await open(false);
    await settle(100);
    expect(screen.queryByText(/Japan is weak and Egypt has the dice for it/)).not.toBeInTheDocument();
    moveOn();
    await settle(LIVE_MIN_MS);
    await steps(20, 1000); // the playback shows the new events one after another
    expect(eventGets()).toBeGreaterThanOrEqual(2); // the first load, then the live read after seq 3
    expect(calls.some((c) => c.url.includes("/events?after=3"))).toBe(true);
    expect(screen.getAllByText(/Japan is weak and Egypt has the dice for it/).length).toBeGreaterThan(0); // the rival's stated reason came through
    expect(screen.getByTestId("live")).toHaveTextContent("Live");
  });

  it("backs off while nothing changes: 3 s, then 6 s, 12 s, 24 s apart", async () => {
    await open(false);
    await settle(100);
    const base = gameGets();
    await settle(3000);
    expect(gameGets()).toBe(base + 1);
    await settle(5800);
    expect(gameGets()).toBe(base + 1);
    await settle(200);
    expect(gameGets()).toBe(base + 2);
    await settle(12_000);
    expect(gameGets()).toBe(base + 3);
    expect(eventGets()).toBe(1); // nothing changed, so the events were never read again
  });

  it("goes back to the fast rate after a change", async () => {
    await open(false);
    await settle(100);
    await settle(3000); // idle: next wait 6 s
    moveOn();
    await settle(6000); // sees the change
    const after = gameGets();
    await settle(3100); // next question after 3 s, not 12
    expect(gameGets()).toBe(after + 1);
  });

  it("shows PAUSED and backs off when the server fails, then LIVE again once it answers", async () => {
    await open(false);
    await settle(100);
    server.failing = true;
    await settle(3000);
    expect(screen.getByTestId("live")).toHaveTextContent("Paused");
    const failed = gameGets();
    await settle(5000);
    expect(gameGets()).toBe(failed); // waiting 6 s, not 3
    server.failing = false;
    await settle(1500);
    expect(screen.getByTestId("live")).toHaveTextContent("Live");
  });

  it("asks nothing while the tab is hidden, shows PAUSED, and carries on when it is shown again", async () => {
    await open(false);
    await settle(100);
    await setHidden(true);
    expect(screen.getByTestId("live")).toHaveTextContent("Paused");
    const before = calls.length;
    await settle(120_000);
    expect(calls.length).toBe(before);
    await setHidden(false);
    expect(screen.getByTestId("live")).toHaveTextContent("Live");
    await settle(3100);
    expect(calls.length).toBeGreaterThan(before);
  });

  it("stops asking when the game has ended, and shows no LIVE tag", async () => {
    server.game = makeGame({ status: "won", isHumanTurn: false, winnerId: "p3" });
    await open(false);
    await settle(100);
    const before = calls.length;
    await settle(120_000);
    expect(calls.length).toBe(before);
    expect(screen.queryByTestId("live")).not.toBeInTheDocument();
  });

  it("stops asking when the page is closed", async () => {
    const fake = fakeAuthService();
    const view = render(
      <AuthProvider service={fake.service}>
        <BoardScreen gameId="g1" />
      </AuthProvider>,
    );
    await act(async () => {
      fake.announce(null);
      await vi.advanceTimersByTimeAsync(100);
    });
    view.unmount();
    const before = calls.length;
    await settle(120_000);
    expect(calls.length).toBe(before);
  });
});

describe("the owner", () => {
  it("is not polled: their page is driven by their own moves, and has no LIVE tag", async () => {
    server.own = ["g1"];
    server.game = makeGame(); // the human's turn
    await open(true);
    await settle(100);
    const before = calls.length;
    await settle(120_000);
    expect(calls.length).toBe(before);
    expect(screen.queryByTestId("live")).not.toBeInTheDocument();
    expect(screen.queryByText("Spectating")).not.toBeInTheDocument();
  });
});

describe("wiring", () => {
  it("live reading uses only the existing read helpers: no new route, no write", () => {
    const hook = readFileSync("src/components/board/useBoard.ts", "utf8");
    const poll = hook.slice(hook.indexOf("const poll = useCallback"), hook.indexOf("const watching"));
    expect(poll).toContain("fetchGame(");
    expect(poll).toContain("fetchEventsAfter(");
    expect(poll).not.toMatch(/postMove|postAdvance|POST/);
    expect(hook).toMatch(/const watching = owner === false/);
  });
});
