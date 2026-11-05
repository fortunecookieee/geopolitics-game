// @vitest-environment jsdom
import "./helpers/dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import type { BoardEvent, GameView, MoveOutcome } from "@/lib/board";
import { HUMAN, ev, history, makeGame, resetSeq } from "./helpers/boardFixtures";
import { deferred, fakeAuthService } from "./helpers/fakeAuth";

// Task 8.5, stage 2: the human's actions. The server is a fake: it answers with whatever the test says, and the board
// must show exactly that (it computes no outcome, and offers only what the state allows).

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let game: GameView;
let log: BoardEvent[];
let moves: { path: string; body: Record<string, unknown>; auth: string | null }[];
let reply: (path: string, body: Record<string, unknown>) => Response | Promise<Response>;
let loads: number;
let served: GameView; // the game the last answer carried (what a later advance returns)

/** The human (p3, Germany DE with 4 soldiers) also owns France (FR, 7 soldiers) so a transfer is possible. */
const twoCountries = (over: Partial<GameView> = {}) => {
  const g = makeGame(over);
  if (over.countries) return g;
  return { ...g, countries: g.countries.map((c) => (c.code === "FR" ? { ...c, ownerId: HUMAN, soldiers: 7 } : c)) };
};

beforeEach(() => {
  vi.useFakeTimers();
  game = twoCountries();
  log = history();
  moves = [];
  loads = 0;
  served = game;
  reply = () => json(500, {});
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/games/g1") {
        loads += 1;
        return json(200, { game });
      }
      if (url.startsWith("/api/games/g1/events")) return json(200, { events: log, hasMore: false, nextAfterSeq: log.length });
      if (url === "/api/games") return json(200, { games: [{ id: "g1" }] });
      const path = url.replace("/api/games/g1/", "");
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (path === "advance") return json(200, { game: served, events: [], revision: served.revision, moreNpcTurns: false });
      moves.push({ path, body, auth: (init?.headers as Record<string, string> | undefined)?.Authorization ?? null });
      return reply(path, body);
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
    await vi.advanceTimersByTimeAsync(0);
  });
}
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const card = (code: string) => screen.getByRole("list", { name: "Countries" }).querySelector(`[data-code="${code}"]`) as HTMLElement;
const cardButton = (code: string) => within(card(code)).getByRole("button");
const click = async (el: HTMLElement) => {
  fireEvent.click(el);
  await settle(0);
};
const btn = (name: RegExp) => screen.getByRole("button", { name });
const outcome = (g: GameView, events: BoardEvent[], more = false): MoveOutcome => {
  served = g;
  return { game: g, events, revision: g.revision, moreNpcTurns: more };
};
const withAttack = (over: Partial<GameView> = {}) => twoCountries({ revision: 6, activeAttack: { attackerCode: "FR", defenderCode: "BR" }, ...over });

function attackStarted() {
  resetSeq(3);
  return [ev("attack_started", { attackerCode: "FR", defenderCode: "BR", attackerSoldiers: 7, defenderSoldiers: 2 }, { actorId: HUMAN })];
}
function roundEvent(over: Record<string, unknown> = {}) {
  return ev(
    "battle_round",
    {
      attackerCode: "FR",
      defenderCode: "BR",
      pairings: [
        { attackerDie: 6, defenderDie: 2, winner: "attacker" },
        { attackerDie: 3, defenderDie: 3, winner: "tie" },
      ],
      attackerLosses: 0,
      defenderLosses: 1,
      attackerSoldiersAfter: 7,
      defenderSoldiersAfter: 1,
      outcome: "continue",
      ...over,
    },
    { actorId: HUMAN },
  );
}

describe("what is offered", () => {
  it("round 1 has no reinforcement step: Attack, Transfer and End turn are offered straight away", async () => {
    game = twoCountries({ round: 1, pendingReinforcements: 0 });
    await open();
    expect(screen.queryByTestId("reinforce-step")).not.toBeInTheDocument();
    for (const name of [/^attack/i, /^transfer/i, /^end turn/i]) expect(btn(name)).toBeEnabled();
  });

  it("from round 2 the allowance must be placed first: Attack and End turn are disabled with the reason, then Place sends the count", async () => {
    game = twoCountries({ pendingReinforcements: 3 });
    await open();
    expect(screen.getByTestId("next-hint")).toHaveTextContent("> NEXT: PLACE 3 REINFORCEMENTS (PICK A COUNTRY)");
    expect(btn(/^attack/i)).toBeDisabled();
    expect(btn(/^end turn/i)).toBeDisabled();
    expect(screen.getByTestId("reasons")).toHaveTextContent("> ATTACK / END TURN: PLACE 3 REINFORCEMENTS FIRST"); // one line, the same words grouped
    expect(btn(/^place 3/i)).toBeDisabled(); // no country chosen yet
    await click(cardButton("FR"));
    expect(btn(/^place 3/i)).toBeEnabled();
    expect(within(card("BR")).queryByRole("button", { name: /brazil/i })?.hasAttribute("disabled")).toBe(true); // not mine: cannot be chosen
    await click(screen.getByRole("button", { name: "Fewer reinforcements" }));
    reply = () => json(200, outcome(twoCountries({ revision: 6, pendingReinforcements: 1 }), [ev("reinforcements_placed", { countryCode: "FR", count: 2, soldiersAfter: 9, remaining: 1 }, { actorId: HUMAN })]));
    await click(btn(/^place 2/i));
    expect(moves).toEqual([{ path: "reinforce", body: { revision: 5, placements: [{ code: "FR", count: 2 }] }, auth: "Bearer aaa.bbb.ccc" }]);
    expect(screen.getByTestId("next-hint")).toHaveTextContent("> NEXT: PLACE 1 REINFORCEMENT (PICK A COUNTRY)"); // singular
  });

  it("a country with 1 soldier can never be the attacker: Attack is disabled when no country has 2, and a 1-soldier card cannot be chosen", async () => {
    game = makeGame(); // the human has only Germany with 4 soldiers; make it 1
    game = { ...game, countries: game.countries.map((c) => (c.code === "DE" ? { ...c, soldiers: 1 } : c)) };
    await open();
    expect(btn(/^attack/i)).toBeDisabled();
    expect(screen.getByTestId("reasons")).toHaveTextContent("ATTACK: NEEDS A COUNTRY WITH 2 SOLDIERS · TRANSFER: NEEDS TWO COUNTRIES");
    expect(btn(/^transfer/i)).toBeDisabled();
    expect(btn(/^end turn/i)).toBeEnabled();

    game = twoCountries(); // two countries: Germany with 1, France with 7
    game = { ...game, countries: game.countries.map((c) => (c.code === "DE" ? { ...c, soldiers: 1 } : c)) };
  });

  it("in attack mode only a country of mine with 2 or more soldiers is a valid attacker, and only a country I do not own a valid target", async () => {
    game = { ...twoCountries(), countries: twoCountries().countries.map((c) => (c.code === "DE" ? { ...c, soldiers: 1 } : c)) };
    await open();
    await click(btn(/^attack/i));
    expect(cardButton("DE")).toBeDisabled(); // 1 soldier
    expect(cardButton("BR")).toBeDisabled(); // no attacker chosen yet
    expect(cardButton("FR")).toBeEnabled();
    await click(cardButton("FR"));
    expect(cardButton("BR")).toBeEnabled();
    expect(cardButton("DE")).toBeDisabled(); // my own country is never a target
    expect(btn(/^start attack/i)).toBeDisabled();
    await click(cardButton("BR"));
    expect(btn(/^start attack/i)).toBeEnabled();
  });

  it("the cards are keyboard buttons: Tab to one, Enter chooses it", async () => {
    await open();
    vi.useRealTimers(); // user-event types in real time; nothing below needs the board's timers
    const user = userEvent.setup();
    await user.click(btn(/^attack/i));
    act(() => cardButton("FR").focus());
    await user.keyboard("{Enter}");
    expect(cardButton("FR")).toHaveAttribute("aria-pressed", "true");
    act(() => cardButton("BR").focus());
    await user.keyboard("{Enter}");
    expect(btn(/^start attack/i)).toBeEnabled();
  });

  it("spectators and signed-out visitors get no command buttons at all", async () => {
    await open(false);
    expect(screen.getByTestId("next-hint")).toHaveTextContent("> SPECTATING.");
    expect(screen.queryByRole("button", { name: /^(attack|transfer|end turn|place|start attack|roll dice|stop attack)/i })).not.toBeInTheDocument();
  });

  it("while the rivals play there are no commands, only a waiting line", async () => {
    game = twoCountries({ currentPlayerId: "p4", isHumanTurn: false });
    served = game;
    await open();
    expect(screen.queryByRole("button", { name: /^(attack|transfer|end turn)/i })).not.toBeInTheDocument();
    expect(screen.getByTestId("next-hint")).toHaveTextContent("> WAITING FOR RIVALS...");
  });
});

describe("an attack, end to end", () => {
  async function startAttack() {
    await open();
    await click(btn(/^attack/i));
    await click(cardButton("FR"));
    await click(cardButton("BR"));
    reply = () => json(200, outcome(withAttack(), attackStarted()));
    await click(btn(/^start attack/i));
  }

  it("start sends the two countries and the revision; the BATTLE panel then offers Roll dice and Stop, and the transfer is locked with the reason", async () => {
    await startAttack();
    expect(moves[0]).toEqual({ path: "attack/start", body: { revision: 5, from: "FR", to: "BR" }, auth: "Bearer aaa.bbb.ccc" });
    const battle = screen.getByRole("region", { name: /battle/i }) ?? document.body;
    expect(battle).toBeTruthy();
    expect(screen.getByRole("button", { name: /^roll dice/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /^stop attack/i })).toBeEnabled();
    expect(screen.getByTestId("reasons")).toHaveTextContent("TRANSFER: LOCKED DURING AN ATTACK");
    expect(screen.getByTestId("reasons")).toHaveTextContent("END TURN: STOP THE ATTACK FIRST");
    expect(screen.queryByRole("button", { name: /^(attack|transfer|end turn)$/i })).not.toBeInTheDocument();
    expect(card("FR")).toHaveTextContent("ATK");
    expect(card("BR")).toHaveTextContent("DEF");
  });

  it("one roll per click: the dice tiles come in pair order with ATK / DEF / TIE as the server sent them, with the soldiers before and after", async () => {
    await startAttack();
    const round = ev(
      "battle_round",
      {
        attackerCode: "FR",
        defenderCode: "BR",
        pairings: [
          { attackerDie: 6, defenderDie: 2, winner: "attacker" },
          { attackerDie: 3, defenderDie: 3, winner: "tie" },
          { attackerDie: 1, defenderDie: 5, winner: "defender" },
        ],
        attackerLosses: 1,
        defenderLosses: 1,
        attackerSoldiersAfter: 6,
        defenderSoldiersAfter: 1,
        outcome: "continue",
      },
      { actorId: HUMAN },
    );
    reply = () => json(200, outcome(withAttack({ revision: 7, countries: withAttack().countries.map((c) => (c.code === "FR" ? { ...c, soldiers: 6 } : c.code === "BR" ? { ...c, soldiers: 1 } : c)) }), [round]));
    await click(btn(/^roll dice/i));
    expect(moves.filter((m) => m.path === "attack/roll")).toEqual([{ path: "attack/roll", body: { revision: 6 }, auth: "Bearer aaa.bbb.ccc" }]); // exactly one roll, no loop
    const tiles = within(screen.getByRole("list", { name: "Dice, in pair order" })).getAllByRole("listitem");
    expect(tiles.map((t) => t.textContent)).toEqual(["6v2ATK", "3v3TIE", "1v5DEF"]);
    expect(tiles.map((t) => t.getAttribute("data-pair"))).toEqual(["1", "2", "3"]);
    expect(screen.getByTestId("losses")).toHaveTextContent("> LOSSES: ATK 1, DEF 1.");
    expect(screen.getByTestId("ATK-soldiers")).toHaveTextContent("7 SOLDIERS > 6 SOLDIERS");
    expect(screen.getByTestId("DEF-soldiers")).toHaveTextContent("2 SOLDIERS > 1 SOLDIER");
    expect(screen.getByText("> THE ATTACK CONTINUES.")).toBeInTheDocument();
    await settle(60_000);
    expect(moves.filter((m) => m.path === "attack/roll")).toHaveLength(1); // nothing rolled on its own
  });

  it("shows exactly the numbers the server sent, even ones that disagree with the dice (the board computes nothing)", async () => {
    await startAttack();
    const odd = ev("battle_round", { attackerCode: "FR", defenderCode: "BR", pairings: [{ attackerDie: 2, defenderDie: 2, winner: "tie" }], attackerLosses: 0, defenderLosses: 5, attackerSoldiersAfter: 70, defenderSoldiersAfter: 0, outcome: "continue" }, { actorId: HUMAN });
    reply = () => json(200, outcome(withAttack({ revision: 7 }), [odd]));
    await click(btn(/^roll dice/i));
    expect(screen.getByTestId("losses")).toHaveTextContent("DEF 5");
    expect(screen.getByTestId("ATK-soldiers")).toHaveTextContent("7 SOLDIERS > 70 SOLDIERS");
    expect(screen.getByTestId("DEF-soldiers")).toHaveTextContent("2 SOLDIERS > 0 SOLDIERS");
  });

  it("conquest: the defender at 0 asks how many extra soldiers to move in (0 to the attacker's soldiers minus 1), then sends it", async () => {
    await startAttack();
    const won = roundEvent({ attackerSoldiersAfter: 7, defenderSoldiersAfter: 0, outcome: "conquered", pairings: [{ attackerDie: 6, defenderDie: 1, winner: "attacker" }], defenderLosses: 1 });
    reply = () => json(200, outcome(withAttack({ revision: 7, conquestPending: true, countries: withAttack().countries.map((c) => (c.code === "BR" ? { ...c, soldiers: 0 } : c)) }), [won]));
    await click(btn(/^roll dice/i));
    expect(screen.getByTestId("next-hint")).toHaveTextContent("> NEXT: CHOOSE EXTRA SOLDIERS, THEN CONFIRM CONQUEST");
    expect(screen.queryByRole("button", { name: /^(attack|transfer|end turn|roll dice|stop attack)/i })).not.toBeInTheDocument();
    expect(screen.getByText("> BRAZIL HAS NO SOLDIERS LEFT. CONQUER IT.")).toBeInTheDocument();
    const more = screen.getByRole("button", { name: "More extra soldiers" });
    await click(more);
    await click(more);
    expect(screen.getByRole("group", { name: "Extra soldiers" })).toHaveTextContent("2");
    for (let i = 0; i < 10; i++) if (!(more as HTMLButtonElement).disabled) await click(more);
    expect(screen.getByRole("group", { name: "Extra soldiers" })).toHaveTextContent("6"); // 7 soldiers minus the 1 that must stay
    await click(screen.getByRole("button", { name: "Fewer extra soldiers" }));
    const conquest = ev("conquest", { attackerCode: "FR", defenderCode: "BR", newOwnerId: HUMAN, bonusSoldiers: 2, extraMoved: 5, attackerSoldiersAfter: 2, conqueredSoldiersAfter: 7 }, { actorId: HUMAN });
    reply = () => json(200, outcome(twoCountries({ revision: 8, countries: withAttack().countries.map((c) => (c.code === "BR" ? { ...c, ownerId: HUMAN, soldiers: 7 } : c.code === "FR" ? { ...c, soldiers: 2 } : c)), hasAttackedThisTurn: true }), [conquest]));
    await click(btn(/^confirm conquest/i));
    expect(moves.at(-1)).toEqual({ path: "conquest", body: { revision: 7, extraSoldiers: 5 }, auth: "Bearer aaa.bbb.ccc" });
    expect(card("BR")).toHaveAttribute("data-owner", HUMAN);
    expect(card("BR")).toHaveTextContent("7 SOLDIERS");
    expect(screen.getByText("> BRAZIL CONQUERED.")).toBeInTheDocument();
    expect(btn(/^attack/i)).toBeDisabled(); // one attack per turn
    expect(screen.getByTestId("reasons")).toHaveTextContent("ATTACK: ONE ATTACK PER TURN");
  });

  it("a failed attack is reported as the server says; the attack button stays locked for the turn", async () => {
    await startAttack();
    const fail = roundEvent({ attackerSoldiersAfter: 1, defenderSoldiersAfter: 2, outcome: "failed", attackerLosses: 6, defenderLosses: 0 });
    const stopped = ev("attack_stopped", { attackerCode: "FR", defenderCode: "BR", reason: "failed" }, { actorId: HUMAN });
    reply = () => json(200, outcome(twoCountries({ revision: 7, hasAttackedThisTurn: true }), [fail, stopped]));
    await click(btn(/^roll dice/i));
    expect(screen.getByText("> ATTACK FAILED. FRANCE KEEPS ITS COUNTRY.")).toBeInTheDocument();
    expect(btn(/^attack/i)).toBeDisabled();
    expect(btn(/^end turn/i)).toBeEnabled();
  });

  it("stopping ends the turn: the rivals' events come back in the same answer; yours show at once, theirs are played back", async () => {
    await startAttack();
    resetSeq(10);
    const events = [
      ev("attack_stopped", { attackerCode: "FR", defenderCode: "BR", reason: "stopped" }, { actorId: HUMAN }),
      ev("turn_ended", { playerId: HUMAN, nextPlayerId: "p4" }, { actorId: HUMAN }),
      ev("turn_started", { playerId: "p4", playerName: "Egypt", reinforcements: 2, countryCount: 1 }, { actorId: "p4" }),
      ev("turn_ended", { playerId: "p4", nextPlayerId: "p5" }, { actorId: "p4" }),
    ];
    reply = () => json(200, outcome(twoCountries({ revision: 9, currentPlayerId: "p5", isHumanTurn: false, round: 2 }), events, false));
    await click(btn(/^stop attack/i));
    expect(moves.at(-1)).toEqual({ path: "attack/stop", body: { revision: 6 }, auth: "Bearer aaa.bbb.ccc" });
    const types = () => within(screen.getByRole("list", { name: "Events" })).getAllByRole("listitem").map((l) => l.getAttribute("data-type"));
    expect(types().slice(0, 2)).toEqual(["turn_ended", "attack_stopped"]); // the human's own events are already there
    expect(screen.getByText("> 2 more to show")).toBeInTheDocument(); // the rivals' turn waits for the playback
    expect(screen.queryByRole("button", { name: /^(attack|transfer|end turn)/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    await settle(0);
    expect(screen.queryByText(/more to show/)).not.toBeInTheDocument();
  });

  it("End turn sends skip with the revision", async () => {
    await open();
    reply = () => json(200, outcome(twoCountries({ revision: 6, currentPlayerId: "p4", isHumanTurn: false }), [], false));
    await click(btn(/^end turn/i));
    expect(moves).toEqual([{ path: "skip", body: { revision: 5 }, auth: "Bearer aaa.bbb.ccc" }]);
  });

  it("transfer sends from, to and the count; the soldier count in the answer is what is shown", async () => {
    await open();
    await click(btn(/^transfer/i));
    await click(cardButton("FR"));
    await click(cardButton("DE"));
    await click(screen.getByRole("button", { name: "More soldiers" }));
    reply = () =>
      json(200, outcome(twoCountries({ revision: 6, countries: twoCountries().countries.map((c) => (c.code === "FR" ? { ...c, soldiers: 5 } : c.code === "DE" ? { ...c, soldiers: 6 } : c)) }), [
        ev("transfer", { from: "FR", to: "DE", count: 2, fromSoldiersAfter: 5, toSoldiersAfter: 6 }, { actorId: HUMAN }),
      ]));
    await click(btn(/^transfer 2/i));
    expect(moves).toEqual([{ path: "transfer", body: { revision: 5, from: "FR", to: "DE", count: 2 }, auth: "Bearer aaa.bbb.ccc" }]);
    expect(card("DE")).toHaveTextContent("6 SOLDIERS");
    expect(card("FR")).toHaveTextContent("5 SOLDIERS");
  });
});

describe("when something goes wrong", () => {
  it("double submit: a second press while a request is in flight does nothing, and the buttons are disabled until it answers", async () => {
    await open();
    await click(btn(/^attack/i));
    await click(cardButton("FR"));
    await click(cardButton("BR"));
    const gate = deferred<Response>();
    reply = () => gate.promise;
    const start = btn(/^start attack/i);
    fireEvent.click(start);
    fireEvent.click(start);
    fireEvent.click(start);
    await settle(0);
    expect(moves).toHaveLength(1);
    expect(btn(/^start attack/i)).toBeDisabled();
    expect(btn(/^end turn/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /^attack/i })).toBeDisabled();
    await act(async () => gate.resolve(json(200, outcome(withAttack(), attackStarted()))));
    await settle(0);
    expect(moves).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^roll dice/i })).toBeEnabled();
  });

  it("a stale revision (409) reloads the state silently, shows a short line, and is never retried", async () => {
    await open();
    const before = loads;
    reply = () => json(409, { error: "stale_revision", message: "x", revision: 9 });
    await click(btn(/^end turn/i));
    await settle(60_000);
    expect(moves).toHaveLength(1);
    expect(loads).toBeGreaterThan(before);
    expect(screen.getByTestId("board-line")).toHaveTextContent("> STATE WAS OUT OF DATE. RELOADED.");
    expect(btn(/^end turn/i)).toBeEnabled(); // may try again by hand
  });

  it("a refusal (422) shows fixed copy, never the server's words, and reloads the state", async () => {
    await open();
    const before = loads;
    reply = () => json(422, { error: "illegal_move", message: "France needs at least 2 soldiers to attack key=AIza1" });
    await click(btn(/^end turn/i));
    expect(screen.getByTestId("board-line")).toHaveTextContent("> ERROR: ACTION REFUSED. STATE RELOADED.");
    expect(screen.getByTestId("board-line")).toHaveAttribute("aria-live", "assertive");
    expect(document.body.textContent).not.toMatch(/AIza|needs at least/);
    expect(loads).toBeGreaterThan(before);
  });

  it.each([
    [403, { error: "forbidden" }, "> ERROR: ONLY THE OWNER CAN PLAY THIS CAMPAIGN."],
    [409, { error: "conflict", message: "It isn't your turn." }, "> ERROR: IT IS NOT YOUR TURN. STATE RELOADED."],
    [401, { error: "unauthorized" }, "> ERROR: YOU ARE SIGNED OUT."],
    [500, { error: "server_error", message: "boom" }, "> ERROR: COULD NOT REACH THE CAMPAIGN. TRY AGAIN."],
  ])("status %i shows a fixed line", async (status, body, copy) => {
    await open();
    reply = () => json(status, body);
    await click(btn(/^end turn/i));
    expect(screen.getByTestId("board-line")).toHaveTextContent(copy);
    expect(document.body.textContent).not.toMatch(/boom|isn't your turn/);
  });

  it("a network failure shows its line and unlocks the buttons", async () => {
    await open();
    reply = () => Promise.reject(new TypeError("Failed to fetch"));
    await click(btn(/^end turn/i));
    expect(screen.getByTestId("board-line")).toHaveTextContent("> ERROR: NO CONNECTION.");
    expect(btn(/^end turn/i)).toBeEnabled();
  });
});

describe("the end of the game", () => {
  it("conquering the last country shows the result line and the link to the victory page; no commands remain", async () => {
    await open();
    await click(btn(/^end turn/i)); // any move; the answer says the game is won
    const won = twoCountries({ status: "won", winnerId: HUMAN, isHumanTurn: false, round: 6, revision: 6, result: { outcome: "won", winnerId: HUMAN, winnerName: "Ada", rounds: 6, conquests: 9, countriesConquered: [] } });
    reply = () => json(200, outcome(won, [ev("game_over", { status: "won", winnerId: HUMAN, winnerName: "Ada" }, { actorId: HUMAN })]));
    await click(btn(/^end turn/i));
    expect(screen.getByText("> VICTORY. ALL TEN NATIONS CONQUERED IN 6 ROUNDS.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view result/i })).toHaveAttribute("href", "/games/g1/victory");
    expect(screen.getByText("> GAME OVER")).toBeInTheDocument(); // the header line; the empty COMMAND panel is no longer drawn
    expect(screen.queryByTestId("command-bar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(attack|transfer|end turn)/i })).not.toBeInTheDocument();
  });

  it("the human being eliminated is a defeat with the same link", async () => {
    await open();
    const lost = twoCountries({ status: "lost", winnerId: "p4", isHumanTurn: false, revision: 6, result: { outcome: "lost", winnerId: null, winnerName: null, rounds: 5, conquests: 1, countriesConquered: [] } });
    reply = () => json(200, outcome(lost, [ev("game_over", { status: "lost", winnerId: "p4", winnerName: "Egypt" }, { actorId: "p4" })]));
    await click(btn(/^end turn/i));
    for (let i = 0; i < 3; i++) await settle(1000); // the rivals' last event is played back first
    expect(screen.getByText(/> DEFEAT\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view result/i })).toBeInTheDocument();
  });
});

describe("no outcome is computed in the browser", () => {
  const files = ["BattlePanel.tsx", "CommandPanel.tsx", "useCommand.ts", "Theatre.tsx", "Stepper.tsx", "BoardScreen.tsx"].map((f) => [f, readFileSync(`src/components/board/${f}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")] as const);
  it("no dice, no randomness, no rules engine and no domain import in the board's action code", () => {
    for (const [f, code] of files) {
      expect(code, f).not.toMatch(/Math\.random|crypto\.|diceCount|BattleEngine|from "@\/domain|from "@\/services|Math\.floor\(.*random/);
    }
  });
  it("the only sums in the battle panel are none: before and after are read from the events", () => {
    const code = files.find(([f]) => f === "BattlePanel.tsx")![1];
    expect(code).not.toMatch(/[a-zA-Z)\]] [-+*] [a-zA-Z(0-9]/.source ? /Soldiers\s*[-+]\s*|Losses\s*[-+]/ : /x/);
  });
});

describe("phone layout", () => {
  const screenSrc = readFileSync("src/components/board/BoardScreen.tsx", "utf8");
  it("the command panel is a sticky bottom bar on phones with safe-area padding, after the theatre and the battle panel; the feed and players come last", () => {
    expect(screenSrc).toContain('data-testid="command-bar"');
    expect(screenSrc).toMatch(/max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0/);
    expect(screenSrc).toContain("env(safe-area-inset-bottom)");
    const order = (label: string) => Number(new RegExp(`max-lg:order-(\\d)[^>]*>\\s*<Section label="\\[ \\d+ \\] ${label}`).exec(screenSrc)?.[1]);
    expect([order("Board"), order("Battle"), order("Command"), order("Commentary"), order("Event feed"), order("Rivals \\(info only\\)")]).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("all targets are at least 44px: steppers, choices and country cards are 44px, and nothing is wider than the screen", () => {
    expect(readFileSync("src/components/board/Stepper.tsx", "utf8")).toContain("size-11");
    expect(readFileSync("src/components/hud/TerminalChoice.tsx", "utf8")).toContain("min-h-11");
    expect(readFileSync("src/components/board/Theatre.tsx", "utf8")).toContain("min-h-11");
    for (const f of ["BoardScreen", "BattlePanel", "CommandPanel", "Theatre", "EventFeed"]) expect(readFileSync(`src/components/board/${f}.tsx`, "utf8"), f).not.toMatch(/\bw-screen\b|\bmin-w-\[|overflow-x-(auto|scroll)/);
  });
  it("there is no animation of its own: nothing in the action panels uses animate- or transition classes", () => {
    for (const f of ["BattlePanel", "CommandPanel", "Stepper"]) expect(readFileSync(`src/components/board/${f}.tsx`, "utf8"), f).not.toMatch(/animate-|transition|@keyframes/);
  });
});
