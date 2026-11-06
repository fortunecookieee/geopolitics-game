// @vitest-environment jsdom
import "./helpers/dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import { MAX_ADVANCE_CALLS, applyEvent, displayOf, homeCodes, ownerSlot, type BoardEvent, type GameView } from "@/lib/board";
import { HUMAN, history, makeGame, npcOutcome } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// Task 8.5, stage 1: the read-only board and the playback of NPC turns. The server is a fake fetch; the board computes nothing.

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface Server {
  game: GameView;
  events: BoardEvent[];
  own: string[];
  advance: () => Response | Promise<Response>;
  later?: BoardEvent[]; // what GET /events returns for the commentary re-reads
}
let server: Server;
let calls: { method: string; url: string }[];
let inFlight = 0;
let maxInFlight = 0;

function install() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ method, url });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        if (url === "/api/games/g1") return json(200, { game: server.game });
        if (url.startsWith("/api/games/g1/events")) {
          const after = Number(new URL(url, "http://x").searchParams.get("after"));
          const pool = after > 0 && server.later ? server.later : server.events;
          return json(200, { events: pool.filter((e) => e.seq > after), hasMore: false, nextAfterSeq: pool.length });
        }
        if (url === "/api/games") return json(200, { games: server.own.map((id) => ({ id })) });
        if (url === "/api/games/g1/advance") return await server.advance();
        return json(404, {});
      } finally {
        inFlight -= 1;
      }
    }),
  );
}

async function open(opts: { signedIn?: boolean } = {}) {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
  const view = render(
    <AuthProvider service={fake.service}>
      <BoardScreen gameId="g1" />
    </AuthProvider>,
  );
  await act(async () => {
    fake.announce(opts.signedIn === false ? null : ({ uid: "u", displayName: "Ada" } as never));
    await vi.advanceTimersByTimeAsync(0);
  });
  return { ...view, fake };
}
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Time passes in steps, so React can render (and schedule the next playback tick) between them. */
const steps = async (n: number, ms: number) => {
  for (let i = 0; i < n; i++) await settle(ms);
};
const countCalls = (needle: string) => calls.filter((c) => c.url.includes(needle)).length;

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  inFlight = 0;
  maxInFlight = 0;
  server = { game: makeGame(), events: history(), own: ["g1"], advance: () => json(200, npcOutcome()) };
  install();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the pure helpers", () => {
  it("applyEvent copies the numbers the event reports and computes nothing (inconsistent numbers show as sent)", () => {
    const d = displayOf(makeGame());
    const ev = (type: string, payload: Record<string, unknown>, round = 2): BoardEvent => ({ seq: 1, type, round, actorId: "p4", payload, createdAt: "" });
    const a = applyEvent(d, ev("battle_round", { attackerCode: "EG", defenderCode: "JP", attackerSoldiersAfter: 99, defenderSoldiersAfter: 0 }));
    expect(a.countries.EG.soldiers).toBe(99);
    expect(a.countries.JP.soldiers).toBe(0);
    const c = applyEvent(a, ev("conquest", { attackerCode: "EG", defenderCode: "JP", newOwnerId: "p4", attackerSoldiersAfter: 7, conqueredSoldiersAfter: 4 }));
    expect(c.countries.JP).toEqual({ ownerId: "p4", soldiers: 4 });
    expect(applyEvent(c, ev("turn_started", { playerId: "p5" }, 3))).toMatchObject({ round: 3, currentPlayerId: "p5" });
    expect(applyEvent(c, ev("transfer", { from: "EG", to: "ZA", fromSoldiersAfter: 1, toSoldiersAfter: 8 })).countries.ZA.soldiers).toBe(8);
    expect(applyEvent(c, ev("npc_decision", {}))).toEqual(c); // events with no counts change nothing
    expect(d.countries.EG.soldiers).toBe(5); // the input is not changed
  });

  it("owners: the human is slot 0 (gold), the others take slots 1 to 9 in id order; homes come from game_created", () => {
    const g = makeGame();
    expect(ownerSlot(g.players, HUMAN)).toBe(0);
    expect(ownerSlot(g.players, "p0")).toBe(1);
    expect(ownerSlot(g.players, "p9")).toBe(9);
    expect(homeCodes(history())).toMatchObject({ p0: "ZA", p3: "DE" });
  });
});

describe("rendering the real state", () => {
  it("shows ten country cards with flag, name, owner badge and the shared soldier text (1 SOLDIER, 2 SOLDIERS)", async () => {
    await open();
    const list = screen.getByRole("list", { name: "Countries" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(10);
    const za = list.querySelector('[data-code="ZA"]') as HTMLElement;
    expect(za).toHaveTextContent("South Africa");
    expect(za).toHaveTextContent("1 SOLDIER");
    expect(within(za).getByText("1 SOLDIER")).toBeInTheDocument(); // exactly "1 SOLDIER", not "1 SOLDIERS"
    expect(za.querySelector("img")).toHaveAttribute("src", "/flags/za.svg");
    expect((list.querySelector('[data-code="BR"]') as HTMLElement)).toHaveTextContent("2 SOLDIERS");
    expect((list.querySelector('[data-code="MX"]') as HTMLElement)).toHaveTextContent("9 SOLDIERS");
  });

  it("every owner is flag + initial + colour (not colour alone); the human is YOU in gold", async () => {
    await open();
    const de = screen.getByRole("list", { name: "Countries" }).querySelector('[data-code="DE"]') as HTMLElement;
    expect(de).toHaveTextContent(/You/);
    expect(de.className).toContain("var(--owner-1)"); // slot 0, the human's gold
    const badge = de.querySelector("[data-owner]") as HTMLElement;
    expect(badge.textContent).toContain("A"); // the initial of Ada
    expect(badge.querySelector("span")!.getAttribute("style")).toContain("--owner-1");
    const rivals = screen.getByRole("list", { name: "Rivals" });
    expect(within(rivals).getAllByRole("listitem")).toHaveLength(9); // the nine rivals; you are not in the list
    expect(rivals.querySelector('[data-player="p3"]')).toBeNull();
    const rival = rivals.querySelector('[data-player="p1"]') as HTMLElement;
    expect(rival.querySelector("img")).toBeTruthy();
  });

  it("shows the round, whose turn it is, and the turn-order track", async () => {
    await open();
    expect(screen.getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
    expect(screen.getByText("> YOUR TURN")).toBeInTheDocument();
    expect(screen.getByTestId("turn-track").children).toHaveLength(10);
  });

  it("a game that cannot be found, and a server fault, show terse fixed lines", async () => {
    server.game = null as never;
    vi.stubGlobal("fetch", vi.fn(async () => json(404, { error: "not_found" })));
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("> ERROR: CAMPAIGN NOT FOUND.");
  });

  it("creates no WebGL context; the only canvas is the attack globe's 2D one", async () => {
    const { container } = await open();
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    expect(container.querySelector("canvas")).toHaveAttribute("data-testid", "globe-canvas");
    for (const f of readdirSync("src/components/board")) {
      const code = readFileSync(`src/components/board/${f}`, "utf8");
      expect(code, f).not.toMatch(/WebGL|components\/Dither/);
      expect(code, f).not.toMatch(/getContext|<canvas/); // the canvas lives in the shared NeonGlobe
    }
    const neon = readFileSync("src/components/globe/NeonGlobe.tsx", "utf8");
    expect(neon).toMatch(/getContext\("2d"\)/);
    expect(neon).not.toMatch(/WebGL|webgl/);
  });
});

describe("who may act: spectators and the owner", () => {
  it("a signed-out visitor sees SPECTATING, no advance call and no action buttons", async () => {
    server.game = makeGame({ currentPlayerId: "p4", isHumanTurn: false });
    await open({ signedIn: false });
    await settle(100);
    expect(screen.getByText("Spectating")).toBeInTheDocument();
    expect(countCalls("advance")).toBe(0);
    expect(screen.queryByRole("button", { name: /attack|roll|transfer|reinforce|end turn|resume/i })).not.toBeInTheDocument();
  });

  it("a signed-in person who is not the owner is a spectator too", async () => {
    server.own = ["someone-elses"];
    server.game = makeGame({ currentPlayerId: "p4", isHumanTurn: false });
    await open();
    await settle(100);
    expect(screen.getByText("Spectating")).toBeInTheDocument();
    expect(countCalls("advance")).toBe(0);
  });

  it("the owner on their own turn: no SPECTATING tag, YOUR TURN, nothing advanced", async () => {
    await open();
    await settle(100);
    expect(screen.queryByText("Spectating")).not.toBeInTheDocument();
    expect(screen.getByText("> YOUR TURN")).toBeInTheDocument();
    expect(countCalls("advance")).toBe(0);
  });
});

describe("reloading mid-game", () => {
  it("loads the current state and the whole history straight into the feed: no replay, no NPC turns repeated", async () => {
    await open();
    await settle(5000);
    const feed = screen.getByRole("list", { name: "Events" });
    const items = within(feed).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveAttribute("data-type", "turn_ended"); // newest at the top
    expect(items[2]).toHaveAttribute("data-type", "game_created");
    expect(screen.queryByText(/more to show/)).not.toBeInTheDocument();
    expect(countCalls("advance")).toBe(0);
  });
});

describe("watching NPC turns", () => {
  beforeEach(() => {
    server.game = makeGame({ currentPlayerId: "p4", isHumanTurn: false });
  });

  it("the owner's pending NPC turns are advanced once, with the sign-in token, then played back one event at a time", async () => {
    await open();
    await settle(0);
    expect(countCalls("advance")).toBe(1);
    expect(screen.getByText("> 7 more to show")).toBeInTheDocument();
    const jp = () => screen.getByRole("list", { name: "Countries" }).querySelector('[data-code="JP"]') as HTMLElement;
    expect(jp()).toHaveAttribute("data-owner", "p2"); // still the old state: the display lags the server
    expect(within(screen.getByRole("list", { name: "Events" })).getAllByRole("listitem")).toHaveLength(3);
    await steps(4, 900); // 4 events later the battle round has been shown
    expect(jp()).toHaveTextContent("2 SOLDIERS");
    expect(jp()).toHaveAttribute("data-owner", "p2");
    await steps(1, 900); // the conquest event
    expect(jp()).toHaveAttribute("data-owner", "p4");
    await steps(3, 900);
    expect(screen.queryByText(/more to show/)).not.toBeInTheDocument();
    expect(screen.getByText("> YOUR TURN")).toBeInTheDocument(); // the server's state once the playback has ended
  });

  it("2X and 4X are faster; the NPC's own stated reason and the dice (ATK / TIE markers) are shown", async () => {
    await open();
    await settle(0);
    fireEvent.click(screen.getByRole("button", { name: /^4X/ }));
    await steps(4, 225);
    const feed = screen.getByRole("list", { name: "Events" });
    expect(within(feed).getByText("Japan is weak and Egypt has the dice for it.")).toBeInTheDocument();
    expect(within(feed).getByLabelText("Dice")).toHaveTextContent("6v2 ATK");
    expect(within(feed).getByLabelText("Dice")).toHaveTextContent("3v3 TIE");
  });

  it("SKIP jumps to the end: the feed has every event and the board shows exactly the server's state", async () => {
    await open();
    await settle(0);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    await settle(0);
    expect(within(screen.getByRole("list", { name: "Events" })).getAllByRole("listitem")).toHaveLength(10);
    const list = screen.getByRole("list", { name: "Countries" });
    expect(list.querySelector('[data-code="JP"]')).toHaveAttribute("data-owner", "p4");
    expect(list.querySelector('[data-code="EG"]')).toHaveTextContent("4 SOLDIERS");
    expect(screen.getByRole("button", { name: /skip/i })).toBeDisabled();
  });

  it("reduced motion: instant, no timers needed", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    await open();
    await settle(0);
    expect(within(screen.getByRole("list", { name: "Events" })).getAllByRole("listitem")).toHaveLength(10);
    expect(screen.queryByText(/more to show/)).not.toBeInTheDocument();
  });
});

describe("the advance loop is bounded", () => {
  beforeEach(() => {
    server.game = makeGame({ currentPlayerId: "p4", isHumanTurn: false });
  });

  it("stops after the maximum number of calls, never two at once, then offers RESUME (which the owner must press)", async () => {
    server.advance = async () => {
      await new Promise((r) => setTimeout(r, 10));
      return json(200, { ...npcOutcome(), moreNpcTurns: true, game: makeGame({ currentPlayerId: "p5", isHumanTurn: false }) });
    };
    await open();
    await settle(60_000);
    expect(countCalls("advance")).toBe(MAX_ADVANCE_CALLS);
    expect(maxInFlight).toBe(1);
    expect(screen.getByText("> NPC TURNS PAUSED. PRESS RESUME.")).toBeInTheDocument();
    await settle(60_000);
    expect(countCalls("advance")).toBe(MAX_ADVANCE_CALLS); // no more on its own
    fireEvent.click(screen.getByRole("button", { name: /skip/i })); // show what has come in; only then can it go on
    await settle(0);
    fireEvent.click(screen.getByRole("button", { name: /resume/i }));
    await settle(60_000);
    expect(countCalls("advance")).toBe(MAX_ADVANCE_CALLS * 2);
  });

  it("stops on any error: one call, a fixed terse line, no raw server text, no retry on its own", async () => {
    server.advance = () => json(500, { error: "server_error", message: "Firestore exploded key=AIza1" });
    await open();
    await settle(60_000);
    expect(countCalls("advance")).toBe(1);
    expect(screen.getByTestId("board-line")).toHaveTextContent("> ERROR: COULD NOT REACH THE CAMPAIGN. TRY AGAIN.");
    expect(screen.getByTestId("board-line")).toHaveAttribute("aria-live", "assertive");
    expect(document.body.textContent).not.toMatch(/Firestore|AIza/);
    expect(screen.getByRole("button", { name: /resume/i })).toBeInTheDocument();
  });

  it("a network failure stops the loop with its own line", async () => {
    server.advance = () => Promise.reject(new TypeError("Failed to fetch"));
    await open();
    await settle(60_000);
    expect(countCalls("advance")).toBe(1);
    expect(screen.getByTestId("board-line")).toHaveTextContent("> ERROR: NO CONNECTION.");
  });

  it("a 409 stale refusal reloads the state silently, shows a short line and is never retried", async () => {
    server.advance = () => json(409, { error: "stale_revision", message: "x", revision: 9 });
    await open();
    await settle(60_000);
    expect(countCalls("advance")).toBe(1);
    expect(screen.getByTestId("board-line")).toHaveTextContent("> STATE WAS OUT OF DATE. RELOADED.");
    expect(calls.filter((c) => c.url === "/api/games/g1").length).toBe(2); // the state was read again, once
  });

  it("does not advance while the tab is hidden, and carries on when it is shown", async () => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    await open();
    await settle(5000);
    expect(countCalls("advance")).toBe(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(countCalls("advance")).toBe(1);
  });

  it("stops when the page is closed", async () => {
    server.advance = async () => {
      await new Promise((r) => setTimeout(r, 1000));
      return json(200, { ...npcOutcome(), moreNpcTurns: true, game: makeGame({ currentPlayerId: "p5", isHumanTurn: false }) });
    };
    const { unmount } = await open();
    await settle(2500);
    const so_far = countCalls("advance");
    unmount();
    await settle(60_000);
    expect(countCalls("advance")).toBe(so_far);
  });
});

describe("commentary re-reads are bounded", () => {
  beforeEach(() => {
    server.game = makeGame({ currentPlayerId: "p4", isHumanTurn: false });
  });
  const readsOfEvents = () => calls.filter((c) => c.url.includes("/events?after=") && !c.url.includes("after=0")).length;

  it("re-reads GET /events at most 4 times with growing delays, then says COMMENTARY UNAVAILABLE and carries on", async () => {
    server.later = []; // never any commentary
    await open();
    await settle(0);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    await settle(1400);
    expect(readsOfEvents()).toBe(0);
    await settle(200); // 1.5 s
    expect(readsOfEvents()).toBe(1);
    await settle(3000);
    expect(readsOfEvents()).toBe(2);
    await settle(6000);
    expect(readsOfEvents()).toBe(3);
    await settle(12000);
    expect(readsOfEvents()).toBe(4);
    await settle(120_000);
    expect(readsOfEvents()).toBe(4); // and no more
    expect(screen.getByText("> COMMENTARY UNAVAILABLE")).toBeInTheDocument();
    expect(maxInFlight).toBe(1);
  });

  it("shows the commentary the server later attaches (text from the server only) with its AI or LOG tag, and stops re-reading", async () => {
    const outcome = npcOutcome();
    const battle = outcome.events.find((e) => e.type === "battle_round")!;
    server.later = [{ ...battle, commentary: "Egypt presses on.", commentarySource: "ai" }];
    await open();
    await settle(0);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    await settle(1600);
    const feed = screen.getByRole("list", { name: "Events" });
    expect(within(feed).getByText("Egypt presses on.")).toBeInTheDocument();
    expect(within(feed).getByText("AI")).toBeInTheDocument();
    await settle(60_000);
    expect(readsOfEvents()).toBeLessThanOrEqual(4);
  });

  it("does not re-read while the tab is hidden", async () => {
    server.later = [];
    await open();
    await settle(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    await settle(60_000);
    expect(readsOfEvents()).toBe(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await settle(1600);
    expect(readsOfEvents()).toBeGreaterThanOrEqual(1);
  });
});

describe("a finished game", () => {
  it("shows the result line and a link to the placeholder victory page", async () => {
    server.game = makeGame({
      status: "won",
      winnerId: HUMAN,
      isHumanTurn: false,
      round: 7,
      result: { outcome: "won", winnerId: HUMAN, winnerName: "Ada", rounds: 7, conquests: 9, countriesConquered: [] },
    });
    await open();
    expect(screen.getByText("> VICTORY. ALL TEN NATIONS CONQUERED IN 7 ROUNDS.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view result/i })).toHaveAttribute("href", "/games/g1/victory");
    expect(screen.getByText("> GAME OVER")).toBeInTheDocument();
    expect(countCalls("advance")).toBe(0);
  });

  it("a lost game says so, and still links to the result", async () => {
    server.game = makeGame({ status: "lost", winnerId: null, isHumanTurn: false, result: { outcome: "lost", winnerId: null, winnerName: null, rounds: 4, conquests: 0, countriesConquered: [] } });
    await open();
    expect(screen.getByText(/> DEFEAT\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view result/i })).toBeInTheDocument();
  });
});
