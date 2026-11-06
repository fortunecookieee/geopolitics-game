// @vitest-environment jsdom
import "./helpers/dom";
import { aliasGame } from "@/lib/ownerAlias";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BattlePanel } from "@/components/board/BattlePanel";
import { PhaseTracker } from "@/components/board/GuideBar";
import { HOW_TO_PLAY_KEY, HowToPlay } from "@/components/board/HowToPlay";
import { PlayersPanel } from "@/components/board/PlayersPanel";
import { BoardScreen } from "@/components/board/BoardScreen";
import { battleOf, commandOf, displayOf, homeCodes, type BoardEvent, type GameView, type HintInput } from "@/lib/board";
import { lastMoveOf, partsText, plainEvent, previousOwners, stepOf, whatNow, type WhatNowInput } from "@/lib/gameGuide";
import { HUMAN, ev, history, makeGame, resetSeq } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// Game screen usability pass: the "what now?" sentence, the turn steps, legal-move highlighting, the one primary button, the
// plain-English feed, the battle result, the rival strip and the first-game hint.

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// ---------------------------------------------------------------- the sentence, per phase (pure)

/** The human (p3) owns Germany (4 soldiers) and France (7), so a transfer is possible. */
const twoCountriesGame = (over: Partial<GameView> = {}): GameView => {
  const g = makeGame(over);
  return { ...g, countries: g.countries.map((c) => (c.code === "FR" ? { ...c, ownerId: HUMAN, soldiers: 7 } : c)) };
};
const countryName = (code: string) => makeGame().countries.find((c) => c.code === code)?.name ?? code;
const input = (g: GameView, over: Partial<WhatNowInput> = {}, canAct = true): WhatNowInput => ({
  game: g,
  command: commandOf(g, canAct),
  spectating: false,
  waiting: false,
  mode: null,
  from: null,
  to: null,
  amount: 1,
  rolled: false,
  countryName,
  rival: null,
  ...over,
});
const hintOnly = (h: WhatNowInput): HintInput => h;

describe("the what-now sentence", () => {
  const attacking = makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" } });
  const conquering = makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" }, conquestPending: true });
  const cases: [string, WhatNowInput, string][] = [
    ["reinforce, no country chosen", input(makeGame({ pendingReinforcements: 3 }), { mode: "reinforce" }), "Reinforce: place 3 soldiers. Pick one of YOUR COUNTRIES."],
    ["reinforce, one soldier", input(makeGame({ pendingReinforcements: 1 }), { mode: "reinforce" }), "Reinforce: place 1 soldier. Pick one of YOUR COUNTRIES."],
    ["reinforce, a country chosen", input(makeGame({ pendingReinforcements: 3 }), { mode: "reinforce", to: "DE", amount: 2 }), "Reinforce: press Place 2 to put them in Germany (3 left to place)."],
    ["idle, everything allowed", input(makeGame()), "Attack one country, move soldiers, or end your turn."],
    ["attack: pick the attacker", input(makeGame(), { mode: "attack" }), "Pick from YOUR COUNTRIES: the country to attack from (it needs 2 or more soldiers)."],
    ["attack: pick a target", input(makeGame(), { mode: "attack", from: "DE" }), "Pick a target from ENEMY COUNTRIES for Germany."],
    ["attack: ready to start", input(makeGame(), { mode: "attack", from: "DE", to: "BR" }), "Press Start attack: Germany against Brazil."],
    ["transfer: pick the source", input(makeGame(), { mode: "transfer" }), "Move soldiers: pick the country to take them from, in YOUR COUNTRIES."],
    ["transfer: pick the receiver", input(makeGame(), { mode: "transfer", from: "DE" }), "Pick the country in YOUR COUNTRIES that receives soldiers from Germany."],
    ["transfer: ready", input(makeGame(), { mode: "transfer", from: "DE", to: "FR", amount: 2 }), "Press Transfer 2 to move 2 soldiers."],
    ["battle, not rolled", input(attacking), "Roll the dice."],
    ["battle, rolled", input(attacking, { rolled: true }), "Roll again, or end the attack. Ending it ends your turn."],
    ["conquest", input(conquering), "Move soldiers into the conquered country, then confirm."],
    ["already attacked: move or end", input(twoCountriesGame({ hasAttackedThisTurn: true })), "You have attacked this turn. Move soldiers, or end your turn."],
    ["already attacked, nothing to move", input(makeGame({ hasAttackedThisTurn: true })), "You have attacked this turn. End your turn."],
    ["waiting for a rival", input(makeGame({ isHumanTurn: false }), { waiting: true, rival: "Egypt" }, false), "Waiting for rivals... Egypt is playing."],
    ["waiting, rival unknown", input(makeGame({ isHumanTurn: false }), { waiting: true }, false), "Waiting for rivals..."],
    ["spectating", input(makeGame(), { spectating: true, rival: "Egypt" }), "Spectating. Egypt is playing."],
    ["game over", input(makeGame({ status: "won" })), "Game over."],
  ];
  it.each(cases)("%s", (_name, h, expected) => {
    expect(whatNow(h)).toBe(expected);
    expect(whatNow(h).length).toBeGreaterThan(0);
    void hintOnly(h);
  });
  it("is one sentence: every line is a single sentence ending the line (no line break)", () => {
    for (const [, h] of cases) expect(whatNow(h)).not.toMatch(/\n/);
  });
});

describe("the turn steps", () => {
  const step = (g: GameView, mode: "attack" | "transfer" | "reinforce" | null = null, canAct = true) => stepOf({ game: g, command: commandOf(g, canAct), mode });
  it("Reinforce while the allowance is unplaced, Attack while choosing or fighting, Move after the attack, while transferring and when moving into a conquest", () => {
    expect(step(makeGame({ pendingReinforcements: 2 }), "reinforce")).toBe("reinforce");
    expect(step(makeGame())).toBe("attack");
    expect(step(makeGame(), "attack")).toBe("attack");
    expect(step(makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" } }))).toBe("attack");
    expect(step(makeGame(), "transfer")).toBe("move");
    expect(step(makeGame({ hasAttackedThisTurn: true }))).toBe("move");
    expect(step(makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" }, conquestPending: true }))).toBe("move");
  });
  it("no step is lit while rivals play or the game is over", () => {
    expect(step(makeGame({ isHumanTurn: false }), null, false)).toBeNull();
    expect(step(makeGame({ status: "lost" }))).toBeNull();
  });
  it("the tracker lights exactly the current step (aria-current, a marker, the others dim) and none when null", () => {
    const { unmount } = render(<PhaseTracker step="attack" />);
    const tracker = screen.getByTestId("phase-tracker");
    expect([...tracker.querySelectorAll("[data-step]")].map((el) => el.getAttribute("data-step"))).toEqual(["reinforce", "attack", "move"]); // the order
    const lit = tracker.querySelectorAll('[data-lit="true"]');
    expect(lit).toHaveLength(1);
    expect(lit[0]).toHaveAttribute("aria-current", "step");
    expect(lit[0]).toHaveTextContent("▶ Attack");
    expect(tracker.querySelector('[data-step="move"]')!.className).toContain("opacity-50");
    unmount();
    render(<PhaseTracker step={null} />);
    expect(screen.getByTestId("phase-tracker").querySelectorAll('[data-lit="true"]')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- the board, rendered

let game: GameView;
let log: BoardEvent[];

beforeEach(() => {
  vi.useFakeTimers();
  log = history();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/games/g1") return json(200, { game });
      if (url.startsWith("/api/games/g1/events")) return json(200, { events: log, hasMore: false, nextAfterSeq: log.length });
      if (url === "/api/games") return json(200, { games: [{ id: "g1" }] });
      if (url.endsWith("/advance")) return json(200, { game, events: [], revision: game.revision, moreNpcTurns: false });
      return json(500, {});
    }),
  );
  window.localStorage.setItem(HOW_TO_PLAY_KEY, "1"); // the first-game hint has its own tests below
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

/** The human (p3) owns Germany (4 soldiers) and France (7); `weakDe` leaves Germany with one soldier (it cannot attack). */
const mine = (over: Partial<GameView> = {}, weakDe = false) => {
  const g = makeGame(over);
  return { ...g, countries: g.countries.map((c) => (c.code === "FR" ? { ...c, ownerId: HUMAN, soldiers: 7 } : c.code === "DE" && weakDe ? { ...c, soldiers: 1 } : c)) };
};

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
const settle = async () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const card = (code: string) => screen.getByRole("list", { name: "Countries" }).querySelector(`[data-code="${code}"]`) as HTMLElement;
const click = async (el: HTMLElement) => {
  fireEvent.click(el);
  await settle();
};
const whatNowText = () => screen.getByTestId("what-now").textContent ?? "";

describe("the what-now line and the tracker on the board", () => {
  it("sits above the board and changes with every choice: idle, attack, attacker chosen, target chosen, cancelled", async () => {
    game = mine();
    await open();
    const line = screen.getByTestId("what-now");
    expect(line.compareDocumentPosition(screen.getByRole("list", { name: "Countries" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(whatNowText()).toContain("Attack one country, move soldiers, or end your turn.");
    expect(screen.getByTestId("phase-tracker").querySelector('[data-lit="true"]')).toHaveAttribute("data-step", "attack");

    await click(screen.getByRole("button", { name: "Attack" }));
    expect(whatNowText()).toContain("Pick from YOUR COUNTRIES: the country to attack from");
    await click(within(card("FR")).getByRole("button"));
    expect(whatNowText()).toContain("Pick a target from ENEMY COUNTRIES for France.");
    await click(within(card("BR")).getByRole("button"));
    expect(whatNowText()).toContain("Press Start attack: France against Brazil.");
    await click(screen.getByRole("button", { name: "Cancel" }));
    expect(whatNowText()).toContain("Attack one country, move soldiers, or end your turn.");

    await click(screen.getByRole("button", { name: "Transfer" }));
    expect(whatNowText()).toContain("Move soldiers: pick the country to take them from, in YOUR COUNTRIES.");
    expect(screen.getByTestId("phase-tracker").querySelector('[data-lit="true"]')).toHaveAttribute("data-step", "move");
  });

  it("round 2 reinforcement: Reinforce is lit and the sentence names the number to place", async () => {
    game = mine({ pendingReinforcements: 3 });
    await open();
    expect(whatNowText()).toContain("Reinforce: place 3 soldiers. Pick one of YOUR COUNTRIES.");
    expect(screen.getByTestId("phase-tracker").querySelector('[data-lit="true"]')).toHaveAttribute("data-step", "reinforce");
    await click(within(card("DE")).getByRole("button"));
    expect(whatNowText()).toContain("press Place 3 to put them in Germany");
  });

  it("while a rival plays: waiting, naming the rival, and no step is lit", async () => {
    game = mine({ isHumanTurn: false, currentPlayerId: "p4" });
    await open();
    expect(whatNowText()).toContain(`Waiting for rivals... ${aliasGame(game).players.find((p) => p.id === "p4")!.name} is playing.`);
    expect(screen.getByTestId("phase-tracker").querySelectorAll('[data-lit="true"]')).toHaveLength(0);
  });

  it("a spectator gets a sentence too and no action buttons", async () => {
    game = mine();
    await open(false);
    expect(whatNowText()).toContain("Spectating.");
    expect(screen.queryByTestId("primary-action")).not.toBeInTheDocument();
  });
});

describe("legal moves: valid cards are lit and say what choosing them does, everything else is dimmed and cannot be pressed", () => {
  const dim = (code: string) => card(code).getAttribute("data-pick") === "invalid";
  it("attack, step 1: only my countries with 2+ soldiers are valid ('Attack from'); everything else is dimmed and disabled", async () => {
    game = mine({}, true); // Germany has 1 soldier, France 7
    await open();
    await click(screen.getByRole("button", { name: "Attack" }));
    expect(card("FR").getAttribute("data-pick")).toBe("valid");
    expect(within(card("FR")).getByTestId("card-role")).toHaveTextContent("Attack from");
    expect(within(card("FR")).getByRole("button")).toBeEnabled();
    for (const code of ["DE", "BR", "JP", "EG"]) {
      expect(dim(code), code).toBe(true);
      expect(card(code).className, code).toContain("opacity-40");
      expect(within(card(code)).getByRole("button"), code).toBeDisabled();
      expect(within(card(code)).queryByTestId("card-role"), code).not.toBeInTheDocument();
    }
  });

  it("attack, step 2: with an attacker chosen the countries I do not own are the valid targets ('Target'); my weak countries stay dimmed", async () => {
    game = mine({}, true);
    await open();
    await click(screen.getByRole("button", { name: "Attack" }));
    await click(within(card("FR")).getByRole("button"));
    for (const code of ["ZA", "BR", "JP", "EG", "MX"]) {
      expect(card(code).getAttribute("data-pick"), code).toBe("valid");
      expect(within(card(code)).getByTestId("card-role"), code).toHaveTextContent("Target");
      expect(within(card(code)).getByRole("button"), code).toBeEnabled();
    }
    expect(dim("DE")).toBe(true); // mine, 1 soldier: cannot attack
    expect(within(card("DE")).getByRole("button")).toBeDisabled();
    expect(within(card("FR")).queryByTestId("card-role")).not.toBeInTheDocument(); // the chosen attacker shows its selected tag instead
    expect(within(card("FR")).getByTestId("card-tag")).toHaveTextContent("From");
  });

  it("transfer: first the countries with 2+ soldiers to take from, then only my own countries to receive", async () => {
    game = mine();
    await open();
    await click(screen.getByRole("button", { name: "Transfer" }));
    expect(within(card("FR")).getByTestId("card-role")).toHaveTextContent("Take from");
    expect(dim("BR")).toBe(true);
    await click(within(card("FR")).getByRole("button"));
    expect(within(card("DE")).getByTestId("card-role")).toHaveTextContent("Move to");
    expect(dim("BR")).toBe(true);
    expect(within(card("BR")).getByRole("button")).toBeDisabled();
  });

  it("reinforce: only my countries are valid ('Place here')", async () => {
    game = mine({ pendingReinforcements: 2 });
    await open();
    for (const code of ["DE", "FR"]) expect(within(card(code)).getByTestId("card-role")).toHaveTextContent("Place here");
    for (const code of ["BR", "JP"]) expect(dim(code)).toBe(true);
  });

  it("nothing looks clickable when nothing is being chosen: the cards are plain boxes, not buttons", async () => {
    game = mine();
    await open();
    expect(within(screen.getByRole("list", { name: "Countries" })).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByTestId("card-role")).toHaveLength(0);
    expect(card("BR").getAttribute("data-pick")).toBeNull();
  });
});

describe("one primary action, always in the same place (straight under the hint)", () => {
  const primary = () => within(screen.getByTestId("primary-action")).getAllByRole("button");
  const names = () => primary().map((b) => b.textContent?.trim());
  it("idle Attack, attack Start attack, reinforce Place N, battle Roll dice, conquest Confirm conquest; exactly one primary at a time", async () => {
    game = mine();
    await open();
    expect(names()).toEqual(["Attack"]);
    await click(screen.getByRole("button", { name: "Attack" }));
    expect(names()).toEqual(["Start attack"]);
    expect(primary()[0]).toBeDisabled(); // nothing chosen yet
  });
  it("reinforce, battle and conquest", async () => {
    game = mine({ pendingReinforcements: 3 });
    await open();
    expect(names()).toEqual(["Place 3"]);
    expect(primary()[0]).toBeDisabled();
    await click(within(card("DE")).getByRole("button"));
    expect(primary()[0]).toBeEnabled();
  });
  it("battle shows Roll dice as the primary and Stop attack as a secondary with the warning", async () => {
    resetSeq(3);
    log = [...history(), ev("attack_started", { attackerCode: "FR", defenderCode: "BR", attackerSoldiers: 7, defenderSoldiers: 2 }, { actorId: HUMAN })];
    game = mine({ activeAttack: { attackerCode: "FR", defenderCode: "BR" } });
    await open();
    expect(names()).toEqual(["Roll dice"]);
    expect(screen.getByRole("button", { name: /^stop attack/i })).toBeInTheDocument();
    expect(within(screen.getByTestId("primary-action")).queryByRole("button", { name: /^stop attack/i })).not.toBeInTheDocument();
    expect(screen.getByText("> STOPPING ENDS YOUR TURN.")).toBeInTheDocument();
  });
  it("conquest shows Confirm conquest", async () => {
    resetSeq(3);
    game = mine({ activeAttack: { attackerCode: "FR", defenderCode: "BR" }, conquestPending: true });
    await open();
    expect(names()).toEqual(["Confirm conquest"]);
  });
  it("the primary comes straight after the hint and before the input controls and the smaller buttons", async () => {
    game = mine({ pendingReinforcements: 3 });
    await open();
    const p = screen.getByTestId("primary-action");
    expect(screen.getByTestId("next-hint").compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(p.compareDocumentPosition(screen.getByTestId("reinforce-step")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(p.compareDocumentPosition(screen.getByRole("group", { name: "Actions" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("the primary is bigger than the secondary buttons on a wide screen", () => {
    const src = readFileSync("src/components/board/CommandPanel.tsx", "utf8");
    expect(src).toContain('primaryChoice = "min-h-12 text-base"');
    expect(src).toContain("lg:min-h-9");
  });
});

// ---------------------------------------------------------------- the plain-English log

describe("the event log in plain English", () => {
  const g = makeGame();
  const created = ev("game_created", { countries: g.countries.map((c) => ({ code: c.code, ownerId: c.ownerId })) }, { round: 1, actorId: null });
  const conquest = ev("conquest", { attackerCode: "DE", defenderCode: "BR", newOwnerId: HUMAN, attackerSoldiersAfter: 3, conqueredSoldiersAfter: 2 }, { actorId: HUMAN });
  const sentence = (e: BoardEvent, from: string | null = null) => partsText(plainEvent(e, g, from));

  it("a conquest reads 'Ada took Brazil from Brazil.' (the previous owner is found by walking the events)", () => {
    const owners = previousOwners([created, conquest]);
    expect(owners.get(conquest.seq)).toBe("p1");
    expect(sentence(conquest, owners.get(conquest.seq) ?? null)).toBe("Ada took Brazil from Brazil.");
    expect(sentence(conquest)).toBe("Ada took Brazil."); // without the history it still reads well
  });
  it("a second conquest of the same country names the new previous owner", () => {
    const second = ev("conquest", { attackerCode: "EG", defenderCode: "BR", newOwnerId: "p4" }, { actorId: "p4" });
    expect(previousOwners([created, conquest, second]).get(second.seq)).toBe(HUMAN);
  });
  it("the other events are plain sentences with the player's name and no capitals-and-arrows", () => {
    expect(sentence(ev("reinforcements_placed", { countryCode: "DE", count: 2 }, { actorId: HUMAN }))).toBe("Ada placed 2 soldiers in Germany.");
    expect(sentence(ev("reinforcements_placed", { countryCode: "DE", count: 1 }, { actorId: HUMAN }))).toBe("Ada placed 1 soldier in Germany.");
    expect(sentence(ev("transfer", { from: "FR", to: "DE", count: 3 }, { actorId: HUMAN }))).toBe("Ada moved 3 soldiers from France to Germany.");
    expect(sentence(ev("attack_started", { attackerCode: "DE", defenderCode: "BR" }, { actorId: HUMAN }))).toBe("Ada attacks Brazil from Germany.");
    expect(sentence(ev("battle_round", { attackerCode: "DE", defenderCode: "BR", attackerLosses: 1, defenderLosses: 0 }))).toBe("Germany lost 1, Brazil lost 0.");
    expect(sentence(ev("attack_stopped", { defenderCode: "BR", reason: "failed" }))).toBe("The attack on Brazil failed.");
    expect(sentence(ev("attack_stopped", { defenderCode: "BR", reason: "stopped" }, { actorId: HUMAN }))).toBe("Ada stopped the attack.");
    expect(sentence(ev("player_eliminated", { playerId: "p1" }))).toBe("Brazil was eliminated.");
    expect(sentence(ev("turn_ended", {}, { actorId: HUMAN }))).toBe("Ada ended their turn.");
    expect(sentence(ev("turn_started", {}, { actorId: "p4", round: 3 }))).toBe("Round 3: Egypt to move.");
    expect(sentence(ev("player_resigned", {}, { actorId: HUMAN }))).toBe("Ada resigned.");
    expect(sentence(ev("game_over", { winnerName: "Ada" }))).toBe("Game over. Ada wins.");
    expect(sentence(ev("something_new", {}))).toBe("Something new.");
  });
  it("player names are separate pieces carrying the player id (so they can be drawn in the owner's colour)", () => {
    const named = plainEvent(conquest, g, "p1").filter((p) => p.playerId);
    expect(named.map((p) => [p.text, p.playerId])).toEqual([["Ada", HUMAN], ["Brazil", "p1"]]);
  });

  it("the feed shows the newest first and draws each name in its owner colour (and the name is text, not colour alone)", async () => {
    game = mine();
    resetSeq(0);
    const first = ev("game_created", { countries: g.countries.map((c) => ({ code: c.code, ownerId: c.ownerId })) }, { round: 1, actorId: null });
    log = [first, ev("turn_started", { playerId: HUMAN }, { actorId: HUMAN }), ev("conquest", { attackerCode: "DE", defenderCode: "BR", newOwnerId: HUMAN }, { actorId: HUMAN })];
    await open();
    const feed = screen.getByRole("list", { name: "Events" });
    const items = within(feed).getAllByRole("listitem");
    const al = Object.fromEntries(aliasGame(game).players.map((p) => [p.id, p.name]));
    expect(al[HUMAN]).toBe("Ada"); // the player keeps their own name
    expect(items[0]).toHaveTextContent(`Ada took Brazil from ${al.p1}.`);
    expect(items[items.length - 1]).toHaveTextContent("The campaign begins.");
    const names = items[0].querySelectorAll("[data-player-name]");
    expect([...names].map((n) => n.getAttribute("data-player-name"))).toEqual([HUMAN, "p1"]);
    expect((names[0] as HTMLElement).style.color).toBe("var(--owner-1)");
    expect((names[1] as HTMLElement).style.color).toMatch(/var\(--owner-\d+\)/);
    expect((names[0] as HTMLElement).style.color).not.toBe((names[1] as HTMLElement).style.color);
  });
});

// ---------------------------------------------------------------- the battle result

describe("the battle result", () => {
  const roll = (over: Record<string, unknown> = {}) =>
    ev(
      "battle_round",
      {
        attackerCode: "DE",
        defenderCode: "BR",
        pairings: [
          { attackerDie: 6, defenderDie: 2, winner: "attacker" },
          { attackerDie: 1, defenderDie: 4, winner: "defender" },
          { attackerDie: 3, defenderDie: 3, winner: "tie" },
        ],
        attackerLosses: 1,
        defenderLosses: 1,
        attackerSoldiersAfter: 3,
        defenderSoldiersAfter: 1,
        outcome: "continue",
        ...over,
      },
      { actorId: HUMAN },
    );
  const events = (): BoardEvent[] => {
    resetSeq(3);
    return [ev("attack_started", { attackerCode: "DE", defenderCode: "BR", attackerSoldiers: 4, defenderSoldiers: 2 }, { actorId: HUMAN }), roll()];
  };
  const g = makeGame({ activeAttack: { attackerCode: "DE", defenderCode: "BR" } });
  const show = (e: BoardEvent[]) => render(<BattlePanel battle={battleOf(e)} game={g} display={displayOf(g)} humanTurn />);

  it("shows both dice of every pair, who won each, and the losses on each side", () => {
    show(events());
    const pairs = screen.getByTestId("dice").querySelectorAll("[data-pair]");
    expect([...pairs].map((p) => [p.querySelector('[data-die="attacker"]')!.textContent, p.querySelector('[data-die="defender"]')!.textContent, p.getAttribute("data-winner")])).toEqual([
      ["6", "2", "attacker"],
      ["1", "4", "defender"],
      ["3", "3", "tie"],
    ]);
    expect(screen.getByTestId("ATK-lost")).toHaveTextContent("Lost 1 soldier");
    expect(screen.getByTestId("DEF-lost")).toHaveTextContent("Lost 1 soldier");
    expect(screen.getByTestId("losses")).toHaveTextContent("> LOSSES: ATK 1, DEF 1.");
  });
  it("a side that lost nothing says so", () => {
    resetSeq(3);
    show([events()[0], roll({ attackerLosses: 0, defenderLosses: 2 })]);
    expect(screen.getByTestId("ATK-lost")).toHaveTextContent("Lost none");
    expect(screen.getByTestId("DEF-lost")).toHaveTextContent("Lost 2 soldiers");
  });
  it("before any roll there is no loss line", () => {
    show(events().slice(0, 1));
    expect(screen.queryByTestId("ATK-lost")).not.toBeInTheDocument();
  });
  it("a new roll re-keys the dice (so the short highlight plays again); the same roll does not", () => {
    const first = events();
    const { rerender } = show(first);
    const before = screen.getByTestId("dice");
    rerender(<BattlePanel battle={battleOf(first)} game={g} display={displayOf(g)} humanTurn />);
    expect(screen.getByTestId("dice")).toBe(before);
    rerender(<BattlePanel battle={battleOf([...first, roll()])} game={g} display={displayOf(g)} humanTurn />);
    expect(screen.getByTestId("dice")).not.toBe(before);
  });
  it("the highlight is under 500ms and is switched off under reduced motion", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const ms = Number(/\.battle-pop > li \{\s*animation: battle-pop (\d+)ms/.exec(css)?.[1]);
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThan(500);
    const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce) {\n  .battle-pop"));
    expect(reduced).toMatch(/\.battle-pop > li \{\s*animation: none;/);
  });
});

// ---------------------------------------------------------------- the rival strip

describe("the rival strip", () => {
  const withProfiles = (over: Partial<GameView> = {}) =>
    makeGame({ npc: { difficulty: "hard", profiles: { p0: "aggressive", p1: "defensive", p2: "balanced", p4: "aggressive", p5: "balanced", p6: "defensive", p7: "aggressive", p8: "balanced", p9: "defensive" } }, ...over });
  const strip = (g: GameView, events: BoardEvent[]) => render(<PlayersPanel game={g} display={displayOf(g)} homes={homeCodes(events)} events={events} />);

  it("each card has the colour, the flag, the counts, the personality badge and the last move; the difficulty is named once", () => {
    resetSeq(0);
    const g = withProfiles();
    const events = [
      ev("game_created", { countries: g.countries.map((c) => ({ code: c.code, ownerId: c.ownerId })) }, { round: 1, actorId: null }),
      ev("turn_started", { playerId: "p4" }, { actorId: "p4" }),
      ev("attack_started", { attackerCode: "EG", defenderCode: "JP" }, { actorId: "p4" }),
      ev("conquest", { attackerCode: "EG", defenderCode: "JP", newOwnerId: "p4" }, { actorId: "p4" }),
      ev("turn_ended", {}, { actorId: "p4" }),
    ];
    strip(g, events);
    const egypt = screen.getByRole("list", { name: "Rivals" }).querySelector('[data-player="p4"]') as HTMLElement;
    expect(egypt.querySelector("[data-owner] span")!.getAttribute("style")).toMatch(/var\(--owner-\d+\)/); // the owner colour is the small dot
    expect(egypt.querySelector("img")).toHaveAttribute("src", "/flags/eg.svg");
    expect(egypt).toHaveTextContent("1 COUNTRY · 5 SOLDIERS");
    expect(within(egypt).getByTestId("profile")).toHaveTextContent("AGGRESSIVE");
    expect(within(egypt).getByTestId("last-move")).toHaveTextContent("Took Japan");
    expect(screen.getByTestId("difficulty")).toHaveTextContent("Rivals play on HARD");
    expect(screen.getAllByTestId("difficulty")).toHaveLength(1);
  });
  it("a player with no countries is greyed out and reads OUT / Eliminated", () => {
    const g = withProfiles({ countries: makeGame().countries.map((c) => (c.ownerId === "p1" ? { ...c, ownerId: "p4" } : c)) });
    strip(g, []);
    const brazil = screen.getByRole("list", { name: "Rivals" }).querySelector('[data-player="p1"]') as HTMLElement;
    expect(brazil.getAttribute("data-out")).toBe("true");
    expect(brazil.className).toContain("opacity-50");
    expect(brazil.className).toContain("grayscale");
    expect(brazil).toHaveTextContent("OUT");
    expect(within(brazil).getByTestId("last-move")).toHaveTextContent("Eliminated");
    const egypt = screen.getByRole("list", { name: "Rivals" }).querySelector('[data-player="p4"]') as HTMLElement;
    expect(egypt.className).not.toContain("grayscale");
  });
  it("last move: before their first turn, then the most meaningful thing they did last turn", () => {
    const g = makeGame();
    expect(lastMoveOf([], g, "p4")).toBe("No move yet");
    resetSeq(0);
    const turn = (...rest: BoardEvent[]) => [ev("turn_started", { playerId: "p4" }, { actorId: "p4" }), ...rest];
    const a = (type: string, payload: Record<string, unknown>) => ev(type, payload, { actorId: "p4" });
    expect(lastMoveOf(turn(a("turn_ended", {})), g, "p4")).toBe("Skipped");
    expect(lastMoveOf(turn(a("reinforcements_placed", { countryCode: "EG", count: 2 }), a("turn_ended", {})), g, "p4")).toBe("Reinforced Egypt");
    expect(lastMoveOf(turn(a("reinforcements_placed", { countryCode: "EG", count: 2 }), a("transfer", { from: "EG", to: "EG", count: 3 })), g, "p4")).toBe("Moved 3 soldiers");
    expect(lastMoveOf(turn(a("attack_started", { defenderCode: "JP" })), g, "p4")).toBe("Attacked Japan");
    expect(lastMoveOf(turn(a("attack_started", { defenderCode: "JP" }), a("attack_stopped", { defenderCode: "JP", reason: "failed" })), g, "p4")).toBe("Attack on Japan failed");
    expect(lastMoveOf(turn(a("attack_started", { defenderCode: "JP" }), a("conquest", { defenderCode: "JP" })), g, "p4")).toBe("Took Japan");
    // only the latest turn counts
    expect(lastMoveOf([...turn(a("conquest", { defenderCode: "JP" })), ...turn(a("turn_ended", {}))], g, "p4")).toBe("Skipped");
    // other players' events are not theirs
    expect(lastMoveOf(turn(ev("conquest", { defenderCode: "JP" }, { actorId: "p5" })), g, "p4")).toBe("Turn started");
  });
  it("the board puts the rivals in the left column under the BOARD picker on a wide screen and keeps them last and collapsed on a phone", () => {
    const src = readFileSync("src/components/board/BoardScreen.tsx", "utf8");
    expect(src).toMatch(/max-lg:order-6">\s*<Section label="\[ 01 \] Rivals \(info only\)"[^>]*collapsedOnPhone/);
  });
});

// ---------------------------------------------------------------- the first-game hint

describe("the first-game how-to-play hint", () => {
  beforeEach(() => window.localStorage.clear());
  it("shows three lines once, and Got it hides it and remembers", () => {
    const { unmount } = render(<HowToPlay />);
    const hint = screen.getByTestId("how-to-play");
    expect(within(hint).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByTestId("how-to-play")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(HOW_TO_PLAY_KEY)).toBe("1");
    unmount();
    render(<HowToPlay />);
    expect(screen.queryByTestId("how-to-play")).not.toBeInTheDocument(); // not shown again in this browser
  });
  it("still works when storage is blocked: it shows, dismisses for this visit, and nothing throws", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<HowToPlay />);
    expect(screen.getByTestId("how-to-play")).toBeInTheDocument();
    expect(() => fireEvent.click(screen.getByRole("button", { name: "Got it" }))).not.toThrow();
    expect(screen.queryByTestId("how-to-play")).not.toBeInTheDocument();
    get.mockRestore();
    set.mockRestore();
  });
  it("on the board it is for the owner only and only until dismissed", async () => {
    window.localStorage.clear();
    game = mine();
    await open();
    expect(screen.getByTestId("how-to-play")).toBeInTheDocument();
    await click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByTestId("how-to-play")).not.toBeInTheDocument();
  });
  it("a spectator never sees it", async () => {
    window.localStorage.clear();
    game = mine();
    await open(false);
    expect(screen.queryByTestId("how-to-play")).not.toBeInTheDocument();
  });
  it("every storage access is inside try/catch", () => {
    const code = readFileSync("src/components/board/HowToPlay.tsx", "utf8");
    for (const m of code.matchAll(/localStorage\.\w+Item/g)) {
      const before = code.slice(0, m.index);
      expect(before.lastIndexOf("try {"), m[0]).toBeGreaterThan(before.lastIndexOf("}\n"));
    }
  });
});
