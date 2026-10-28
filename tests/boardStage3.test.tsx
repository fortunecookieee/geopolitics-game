// @vitest-environment jsdom
import "./helpers/dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BattlePanel } from "@/components/board/BattlePanel";
import { BoardScreen } from "@/components/board/BoardScreen";
import { CommentaryPanel } from "@/components/board/CommentaryPanel";
import { ResultScreen } from "@/components/board/ResultScreen";
import { battleOf, commandOf, displayOf, namesOf, nextHint, standingsOf, type BoardEvent, type GameView, type HintInput } from "@/lib/board";
import { HUMAN, ev, history, makeGame, resetSeq } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// Task 8.5, stage 3: the commentary panel, the next-step hint, the battle panel states, the endings.

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const game = makeGame();
const names = namesOf(game);

describe("COMMENTARY panel", () => {
  const withText = (seq: number, text: string, source: "ai" | "template", type = "battle_round"): BoardEvent => ({ seq, type, round: 2, actorId: "p4", payload: { attackerCode: "EG", defenderCode: "JP", attackerSoldiersAfter: 4, defenderSoldiersAfter: 2 }, commentary: text, commentarySource: source, createdAt: "" });

  it("shows the newest commentary text from the events, with the AI tag and where it came from", () => {
    render(<CommentaryPanel events={[withText(1, "Old line.", "template"), withText(2, "Egypt presses on.", "ai")]} names={names} loading={false} gone={false} />);
    const panel = screen.getByTestId("commentary");
    expect(within(panel).getByText("AI", { selector: "span" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("Egypt presses on.");
    expect(panel).toHaveTextContent("AI-WRITTEN");
    expect(panel).not.toHaveTextContent("Old line.");
    expect(panel).not.toHaveTextContent("UNAVAILABLE");
  });

  it("shows built-in LOG commentary too, and never says unavailable while there is text, even after the re-reads gave up", () => {
    render(<CommentaryPanel events={[withText(1, "Brazil holds.", "template")]} names={names} loading={false} gone />);
    expect(screen.getByTestId("commentary")).toHaveTextContent("Brazil holds.");
    expect(screen.getByTestId("commentary")).toHaveTextContent("LOG");
    expect(screen.getByTestId("commentary")).not.toHaveTextContent("UNAVAILABLE");
  });

  it("says unavailable only when there is truly none and the bounded re-reads are over; loading and 'none yet' are different", () => {
    const { rerender } = render(<CommentaryPanel events={[]} names={names} loading={false} gone />);
    expect(screen.getByText("> COMMENTARY UNAVAILABLE")).toBeInTheDocument();
    rerender(<CommentaryPanel events={[]} names={names} loading gone={false} />);
    expect(screen.getByText("> COMMENTARY LOADING...")).toBeInTheDocument();
    rerender(<CommentaryPanel events={[]} names={names} loading={false} gone={false} />);
    expect(screen.getByText("> NO COMMENTARY YET.")).toBeInTheDocument();
  });

  describe("on the board", () => {
    let server: { game: GameView; events: BoardEvent[] };
    beforeEach(() => {
      vi.useFakeTimers();
      vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (url === "/api/games/g1") return json(200, { game: server.game });
          if (url.startsWith("/api/games/g1/events")) return json(200, { events: server.events, hasMore: false, nextAfterSeq: server.events.length });
          if (url === "/api/games") return json(200, { games: [{ id: "g1" }] });
          return json(404, {});
        }),
      );
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });
    async function open(signedIn = true) {
      const fake = fakeAuthService();
      fake.spies.getIdToken.mockResolvedValue("a.b.c");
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

    it("a reloaded game shows the latest commentary already in its history, in its own panel", async () => {
      const events = history();
      events.push({ ...ev("battle_round", { attackerCode: "EG", defenderCode: "JP" }), commentary: "Japan wobbles.", commentarySource: "ai" });
      server = { game: makeGame(), events };
      await open();
      expect(screen.getByTestId("commentary")).toHaveTextContent("Japan wobbles.");
      expect(screen.queryByText("> COMMENTARY UNAVAILABLE")).not.toBeInTheDocument();
    });

    it("the panel sits between the battle and the feed (phone order 4), collapsed on phones", () => {
      const src = readFileSync("src/components/board/BoardScreen.tsx", "utf8");
      expect(src).toMatch(/max-lg:order-4[^>]*>\s*<Section label="\[ 05 \] Commentary"[^>]*collapsedOnPhone/);
    });
  });
});

describe("the next-step hint", () => {
  const base = (over: Partial<HintInput> = {}, g: GameView = makeGame()): HintInput => ({
    game: g,
    command: commandOf(g, true),
    spectating: false,
    waiting: false,
    mode: null,
    from: null,
    to: null,
    amount: 1,
    rolled: false,
    ...over,
  });
  const reinforce = makeGame({ pendingReinforcements: 6 });
  const attacking = makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" } });
  const conquering = makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" }, conquestPending: true });
  const twoCountries = makeGame().countries.map((c) => (c.code === "FR" ? { ...c, ownerId: HUMAN } : c));
  const attacked = makeGame({ hasAttackedThisTurn: true, countries: twoCountries });
  const lonely = makeGame({ hasAttackedThisTurn: true, countries: makeGame().countries.map((c) => (c.code === "DE" ? { ...c, soldiers: 1 } : c)) });

  it.each<[string, HintInput, string]>([
    ["reinforcements, none chosen", base({ mode: "reinforce" }, reinforce), "> NEXT: PLACE 6 REINFORCEMENTS (PICK A COUNTRY)"],
    ["one reinforcement left", base({ mode: "reinforce" }, makeGame({ pendingReinforcements: 1 })), "> NEXT: PLACE 1 REINFORCEMENT (PICK A COUNTRY)"],
    ["reinforcements, a country chosen", base({ mode: "reinforce", to: "DE", amount: 6 }, reinforce), "> NEXT: PRESS PLACE 6"],
    ["main, nothing chosen", base(), "> NEXT: ATTACK, TRANSFER OR END TURN"],
    ["attack, no attacker", base({ mode: "attack" }), "> NEXT: PICK YOUR ATTACKER (2+ SOLDIERS)"],
    ["attack, no target", base({ mode: "attack", from: "DE" }), "> NEXT: PICK A TARGET"],
    ["attack, ready", base({ mode: "attack", from: "DE", to: "BR" }), "> NEXT: PRESS START ATTACK"],
    ["transfer, no source", base({ mode: "transfer" }), "> NEXT: PICK THE COUNTRY TO TAKE SOLDIERS FROM"],
    ["transfer, no destination", base({ mode: "transfer", from: "DE" }), "> NEXT: PICK THE COUNTRY TO RECEIVE THEM"],
    ["transfer, ready", base({ mode: "transfer", from: "DE", to: "FR", amount: 2 }), "> NEXT: PRESS TRANSFER 2"],
    ["attack started, not rolled", base({}, attacking), "> NEXT: ROLL THE DICE"],
    ["attack started, rolled", base({ rolled: true }, attacking), "> NEXT: ROLL AGAIN OR STOP THE ATTACK (STOPPING ENDS YOUR TURN)"],
    ["conquest", base({}, conquering), "> NEXT: CHOOSE EXTRA SOLDIERS, THEN CONFIRM CONQUEST"],
    ["after the turn's attack", base({}, attacked), "> NEXT: TRANSFER OR END TURN"],
    ["nothing left but ending the turn", base({}, lonely), "> NEXT: END TURN"],
    ["rivals playing", base({ waiting: true, command: commandOf(makeGame(), false) }), "> WAITING FOR RIVALS..."],
    ["spectating", base({ spectating: true }), "> SPECTATING."],
    ["game over", base({}, makeGame({ status: "won" })), "> GAME OVER."],
  ])("%s", (_name, input, expected) => {
    expect(nextHint(input)).toBe(expected);
  });

  it("the COMMAND panel shows it on top, as a polite live line", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/games/g1" ? json(200, { game: makeGame({ pendingReinforcements: 6 }) }) : url.startsWith("/api/games/g1/events") ? json(200, { events: history(), hasMore: false, nextAfterSeq: 3 }) : url === "/api/games" ? json(200, { games: [{ id: "g1" }] }) : json(404, {}),
      ),
    );
    const fake = fakeAuthService();
    fake.spies.getIdToken.mockResolvedValue("a.b.c");
    render(
      <AuthProvider service={fake.service}>
        <BoardScreen gameId="g1" />
      </AuthProvider>,
    );
    await act(async () => {
      fake.announce({ uid: "u", displayName: "Ada" } as never);
      await vi.advanceTimersByTimeAsync(0);
    });
    const hint = screen.getByTestId("next-hint");
    expect(hint).toHaveTextContent("> NEXT: PLACE 6 REINFORCEMENTS (PICK A COUNTRY)");
    expect(hint).toHaveAttribute("aria-live", "polite");
    expect(hint.compareDocumentPosition(screen.getByRole("group", { name: "Actions" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // above the actions
    // a card clicked in reinforcement mode shows a clear selected state
    fireEvent.click(within(screen.getByRole("list", { name: "Countries" }).querySelector('[data-code="DE"]') as HTMLElement).getByRole("button"));
    const de = screen.getByRole("list", { name: "Countries" }).querySelector('[data-code="DE"]') as HTMLElement;
    expect(de).toHaveAttribute("data-selected", "true");
    expect(within(de).getByRole("button")).toHaveAttribute("aria-pressed", "true");
    expect(within(de).getByTestId("card-tag")).toHaveTextContent(/place here · selected/i);
    expect(screen.getByTestId("next-hint")).toHaveTextContent("> NEXT: PRESS PLACE 6");
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});

describe("BATTLE panel states", () => {
  const rivalBattle = (): BoardEvent[] => {
    resetSeq(0);
    return [
      ev("attack_started", { attackerCode: "EG", defenderCode: "JP", attackerSoldiers: 5, defenderSoldiers: 3 }, { actorId: "p4" }),
      ev("battle_round", { attackerCode: "EG", defenderCode: "JP", pairings: [{ attackerDie: 6, defenderDie: 2, winner: "attacker" }], attackerLosses: 0, defenderLosses: 1, attackerSoldiersAfter: 5, defenderSoldiersAfter: 2, outcome: "continue" }, { actorId: "p4" }),
    ];
  };
  const ownBattle = (): BoardEvent[] => [
    ev("attack_started", { attackerCode: "DE", defenderCode: "BR", attackerSoldiers: 4, defenderSoldiers: 2 }, { actorId: HUMAN }),
    ev("battle_round", { attackerCode: "DE", defenderCode: "BR", pairings: [{ attackerDie: 1, defenderDie: 6, winner: "defender" }], attackerLosses: 1, defenderLosses: 0, attackerSoldiersAfter: 1, defenderSoldiersAfter: 2, outcome: "failed" }, { actorId: HUMAN }),
    ev("attack_stopped", { attackerCode: "DE", defenderCode: "BR", reason: "failed" }, { actorId: HUMAN }),
  ];
  const panel = (events: BoardEvent[], g: GameView, humanTurn: boolean, canRoll = false) =>
    render(<BattlePanel battle={battleOf(events)} game={g} display={displayOf(g)} humanTurn={humanTurn} canRoll={canRoll} busy={false} onRoll={() => {}} onStop={() => {}} />);

  it("on my turn with no attack active, a rival's finished battle is not shown as current: NO ATTACK IN PROGRESS", () => {
    panel(rivalBattle(), makeGame(), true);
    expect(screen.getByText("> NO ATTACK IN PROGRESS.")).toBeInTheDocument();
    expect(screen.queryByTestId("battle-label")).not.toBeInTheDocument();
    expect(screen.queryByTestId("ATK-soldiers")).not.toBeInTheDocument();
  });

  it("my own finished battle stays visible, labelled LAST BATTLE", () => {
    panel(ownBattle(), makeGame({ hasAttackedThisTurn: true }), true);
    expect(screen.getByTestId("battle-label")).toHaveTextContent(/last battle/i);
    expect(screen.getByText("> ATTACK FAILED. GERMANY KEEPS ITS COUNTRY.")).toBeInTheDocument();
  });

  it("while the rivals play, their battle is shown as it unfolds, labelled LIVE until it ends, then LAST BATTLE", () => {
    const events = rivalBattle();
    const { unmount } = panel(events, makeGame({ currentPlayerId: "p4", isHumanTurn: false }), false);
    expect(screen.getByTestId("battle-label")).toHaveTextContent(/live/i);
    expect(screen.getByTestId("ATK-soldiers")).toHaveTextContent("5 SOLDIERS > 5 SOLDIERS");
    unmount();
    panel([...events, ev("attack_stopped", { attackerCode: "EG", defenderCode: "JP", reason: "stopped" }, { actorId: "p4" })], makeGame({ currentPlayerId: "p4", isHumanTurn: false }), false);
    expect(screen.getByTestId("battle-label")).toHaveTextContent(/last battle/i);
  });

  it("an attack in progress is LIVE and offers ROLL DICE and STOP ATTACK with the warning that stopping ends the turn", () => {
    panel(ownBattle().slice(0, 1), makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" } }), true, true);
    expect(screen.getByTestId("battle-label")).toHaveTextContent(/live/i);
    expect(screen.getByRole("button", { name: /^roll dice/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /continue attack/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^stop attack/i })).toBeInTheDocument();
    expect(screen.getByText("> STOPPING ENDS YOUR TURN.")).toBeInTheDocument();
  });

  it("the soldiers read BEFORE > AFTER with the shared 1 SOLDIER / 2 SOLDIERS helper, and nothing like '1 > 0 · 0 SOLDIERS'", () => {
    panel(ownBattle(), makeGame({ hasAttackedThisTurn: true }), true);
    expect(screen.getByTestId("ATK-soldiers")).toHaveTextContent("4 SOLDIERS > 1 SOLDIER");
    expect(screen.getByTestId("DEF-soldiers")).toHaveTextContent("2 SOLDIERS > 2 SOLDIERS");
    expect(screen.getAllByText("Before > after")).toHaveLength(2);
    for (const id of ["ATK-soldiers", "DEF-soldiers"]) expect(screen.getByTestId(id).textContent).not.toMatch(/·|\d >\s*\d(?! SOLDIER)/);
  });

  it("a defender knocked to 0 reads '0 SOLDIERS' cleanly", () => {
    const events = rivalBattle();
    events[1] = { ...events[1], payload: { ...events[1].payload, defenderSoldiersAfter: 0, outcome: "conquered" } };
    panel(events, makeGame({ currentPlayerId: "p4", isHumanTurn: false }), false);
    expect(screen.getByTestId("DEF-soldiers")).toHaveTextContent("3 SOLDIERS > 0 SOLDIERS");
  });
});

describe("the ending: the placeholder result page", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => vi.unstubAllGlobals());
  const serve = (g: GameView | null, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => (g ? json(status, { game: g }) : json(404, {}))));
  const done = async () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

  const finished = (status: "won" | "lost"): GameView => {
    const g = makeGame({ status, isHumanTurn: false, winnerId: status === "won" ? HUMAN : "p4", round: 6, result: { outcome: status, winnerId: status === "won" ? HUMAN : null, winnerName: null, rounds: 6, conquests: 3, countriesConquered: [] } });
    // the real final state: the winner holds all ten countries
    const winner = status === "won" ? HUMAN : "p4";
    return { ...g, countries: g.countries.map((c) => (c.code === (status === "won" ? "DE" : "EG") ? c : { ...c, ownerId: winner })) };
  };

  it("WIN: shows WIN, the result line, standings from the real state (most countries first), and a link to start a new campaign", async () => {
    serve(finished("won"));
    render(<ResultScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("outcome")).toHaveTextContent("WIN");
    expect(screen.getByText("> VICTORY. ALL TEN NATIONS CONQUERED IN 6 ROUNDS.")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Final standings" })).getAllByRole("listitem");
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveAttribute("data-player", HUMAN);
    expect(rows[0]).toHaveTextContent("10 COUNTRIES");
    expect(rows.at(-1)).toHaveTextContent("OUT"); // everyone else holds nothing
    expect(screen.getByRole("link", { name: /start a new campaign/i })).toHaveAttribute("href", "/new-game");
    expect(screen.getByRole("link", { name: /back to the board/i })).toHaveAttribute("href", "/games/g1");
  });

  it("LOSS: shows LOSS and who won", async () => {
    serve(finished("lost"));
    render(<ResultScreen gameId="g1" />);
    await done();
    expect(screen.getByTestId("outcome")).toHaveTextContent("LOSS");
    expect(screen.getByText(/> DEFEAT\. .* WINS\./)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Final standings" })).getAllByRole("listitem")[0]).toHaveAttribute("data-player", "p4");
    expect(screen.getByRole("link", { name: /start a new campaign/i })).toBeInTheDocument();
  });

  it("standings come from the real state: sorted by countries, then soldiers, with no invented numbers", () => {
    const rows = standingsOf(finished("won"));
    expect(rows.map((r) => r.countries)).toEqual([...rows.map((r) => r.countries)].sort((a, b) => b - a));
    expect(rows.reduce((n, r) => n + r.countries, 0)).toBe(10);
  });

  it("a game still in progress says so and offers the board; a missing game shows a fixed error", async () => {
    serve(makeGame());
    const { unmount } = render(<ResultScreen gameId="g1" />);
    await done();
    expect(screen.getByText("> THIS CAMPAIGN IS NOT FINISHED YET.")).toBeInTheDocument();
    unmount();
    serve(null);
    render(<ResultScreen gameId="nope" />);
    await done();
    expect(screen.getByRole("alert")).toHaveTextContent("> ERROR: CAMPAIGN NOT FOUND.");
  });

  it("the victory route is the placeholder for 8.9 and renders the result screen", () => {
    const page = readFileSync("src/app/games/[id]/victory/page.tsx", "utf8");
    expect(page).toContain("PLACEHOLDER for task 8.9");
    expect(page).toContain("<ResultScreen");
  });
});

describe("page shape", () => {
  const board = readFileSync("src/components/board/BoardScreen.tsx", "utf8");
  it("no empty space on tall screens: the board fills the height (flex column, a growing grid whose last row stretches, panels fill their cells, the feed grows with the screen)", () => {
    expect(board).toMatch(/<main className="mx-auto flex w-full[^"]*flex-1 flex-col/);
    expect(board).toMatch(/grid min-w-0 flex-1 gap-6 max-lg:content-start[^"]*lg:grid-rows-\[auto_auto_1fr\]/);
    expect(readFileSync("src/components/board/Section.tsx", "utf8")).toContain("h-full");
    expect(readFileSync("src/components/board/EventFeed.tsx", "utf8")).toContain("lg:max-h-[clamp(18rem,calc(100dvh-14rem),60rem)]");
  });
  it("no new WebGL: no canvas, context or heavy animation component anywhere in the board", () => {
    for (const f of readdirSync("src/components/board")) {
      expect(readFileSync(`src/components/board/${f}`, "utf8"), f).not.toMatch(/getContext|WebGL|<canvas|components\/(Dither|Radar|ReflectiveCard)|BackgroundDither/);
    }
    expect(readFileSync("src/app/games/[id]/victory/page.tsx", "utf8")).not.toMatch(/WebGL|Dither|Radar|ReflectiveCard/);
  });
});
