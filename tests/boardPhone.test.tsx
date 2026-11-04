// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import { SiteHeader } from "@/components/header/SiteHeader";
import type { BoardEvent, GameView } from "@/lib/board";
import { HUMAN, ev, history, makeGame, resetSeq } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// The phone layout of the board (360 to 430px). jsdom has no layout engine, so these tests check the classes and the CSS
// variable that produce the layout, and the one-instance rules; the pixel sizes themselves are NOT measured here.

const pathname = vi.hoisted(() => ({ value: "/games/g1" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let game: GameView;
let log: BoardEvent[];
const src = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function stubMedia(compact: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: compact && q.includes("1023"), media: q, addEventListener() {}, removeEventListener() {} }));
}

beforeEach(() => {
  vi.useFakeTimers();
  pathname.value = "/games/g1";
  game = makeGame();
  log = history();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (url === "/api/games/g1" ? json(200, { game }) : url.startsWith("/api/games/g1/events") ? json(200, { events: log, hasMore: false, nextAfterSeq: log.length }) : url === "/api/games" ? json(200, { games: [{ id: "g1" }] }) : json(404, {}))),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty("--command-bar-h");
});

async function open(signedIn = true) {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("a.b.c");
  const view = render(
    <AuthProvider service={fake.service}>
      <BoardScreen gameId="g1" />
    </AuthProvider>,
  );
  await act(async () => {
    fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null);
    await vi.advanceTimersByTimeAsync(0);
  });
  return view;
}

describe("the compact command bar", () => {
  it("is fixed to the bottom, at most 40% of the screen (it scrolls inside itself), with safe-area padding, and its panel has no extra chrome", async () => {
    stubMedia(true);
    await open();
    const bar = screen.getByTestId("command-bar");
    for (const c of ["max-lg:fixed", "max-lg:inset-x-0", "max-lg:bottom-0", "max-lg:max-h-[40dvh]", "max-lg:overflow-y-auto", "max-lg:pb-[calc(env(safe-area-inset-bottom)+0.5rem)]", "max-lg:order-3"]) {
      expect(bar.className, c).toContain(c);
    }
    expect(bar.className).not.toContain("45dvh");
    expect(bar.querySelector(".hud-panel")).toBeNull(); // the flat label, not a cut-corner panel with a tag to clip
  });

  it("idle: a hint on one line, the ONE primary button (Attack), then Transfer and End as a row of two smaller 44px buttons (full names kept for screen readers)", async () => {
    stubMedia(true);
    await open();
    const hint = screen.getByTestId("next-hint");
    expect(hint.className).toContain("max-lg:line-clamp-1");
    expect(hint.getAttribute("title")).toBe("> NEXT: ATTACK, TRANSFER OR END TURN"); // the whole line is still there when it is cut
    const primary = screen.getByTestId("primary-action");
    expect(within(primary).getByRole("button", { name: "Attack" })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: "Actions" });
    expect(group.className).toContain("grid-cols-2");
    expect(group.className).toContain("lg:grid-cols-1");
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Transfer", "End turn"]);
    expect(buttons[1]).toHaveTextContent("End");
    expect(readFileSync("src/components/hud/TerminalChoice.tsx", "utf8")).toContain("min-h-11"); // every choice is at least 44px tall
    for (const b of buttons) expect(b.parentElement!.className).toContain("w-full");
  });

  it("the reasons are ONE short line inside the hint area (grouped), not extra rows under each button", async () => {
    stubMedia(true);
    game = makeGame({ pendingReinforcements: 3 });
    await open();
    const reasons = screen.getAllByTestId("reasons");
    expect(reasons).toHaveLength(1);
    expect(reasons[0].className).toContain("max-lg:line-clamp-1");
    expect(reasons[0]).toHaveTextContent("> ATTACK / END TURN: PLACE 3 REINFORCEMENTS FIRST");
    expect(screen.getByRole("group", { name: "Actions" }).textContent).not.toMatch(/FIRST|NEEDS|LOCKED/); // nothing extra inside the button row
  });

  it("an attack in progress: ROLL DICE and STOP ATTACK are in the bar (once), not duplicated in the BATTLE panel", async () => {
    stubMedia(true);
    resetSeq(3);
    log = [...history(), ev("attack_started", { attackerCode: "FR", defenderCode: "BR", attackerSoldiers: 7, defenderSoldiers: 2 }, { actorId: HUMAN })];
    game = makeGame({ activeAttack: { attackerCode: "FR", defenderCode: "BR" }, countries: makeGame().countries.map((c) => (c.code === "FR" ? { ...c, ownerId: HUMAN, soldiers: 7 } : c)) });
    await open();
    const bar = screen.getByTestId("command-bar");
    expect(within(bar).getByRole("button", { name: /^roll dice/i })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: /^stop attack/i })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^roll dice/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^stop attack/i })).toHaveLength(1);
    expect(within(bar).getByText("> STOPPING ENDS YOUR TURN.")).toBeInTheDocument();
  });

  it("on a wide screen the roll controls are in COMMAND too (once, never in the BATTLE panel) and the bar is not fixed", async () => {
    stubMedia(false);
    resetSeq(3);
    log = [...history(), ev("attack_started", { attackerCode: "FR", defenderCode: "BR", attackerSoldiers: 7, defenderSoldiers: 2 }, { actorId: HUMAN })];
    game = makeGame({ activeAttack: { attackerCode: "FR", defenderCode: "BR" }, countries: makeGame().countries.map((c) => (c.code === "FR" ? { ...c, ownerId: HUMAN, soldiers: 7 } : c)) });
    await open();
    expect(screen.getAllByRole("button", { name: /^roll dice/i })).toHaveLength(1);
    expect(within(screen.getByTestId("primary-action")).getByRole("button", { name: /^roll dice/i })).toBeInTheDocument();
    expect(screen.getByTestId("command-bar").className).toContain("max-lg:fixed"); // fixed only below 1024px
  });

  it("an action that needs input expands the same bar (stepper, the primary place button and a way to cancel), still inside the 40% limit", async () => {
    stubMedia(true);
    game = makeGame({ pendingReinforcements: 3 });
    await open();
    const step = screen.getByTestId("reinforce-step");
    expect(within(step).getByRole("group", { name: "Reinforcements" })).toBeInTheDocument();
    expect(within(screen.getByTestId("primary-action")).getByRole("button", { name: /^place 3/i })).toBeInTheDocument(); // the primary button, in its fixed place
    const src2 = src("src/components/board/CommandPanel.tsx");
    expect((src2.match(/Cancel/g) ?? []).length).toBeGreaterThanOrEqual(2); // attack and transfer can each be closed back to the compact bar
  });
});

describe("the page is never hidden by the bar", () => {
  it("publishes the bar's measured height as --command-bar-h while it is fixed, and removes it afterwards", async () => {
    stubMedia(true);
    const observers: { cb: () => void }[] = [];
    vi.stubGlobal("ResizeObserver", class { cb: () => void; constructor(cb: () => void) { this.cb = cb; observers.push(this); } observe() {} disconnect() {} });
    let height = 118.2;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.dataset.testid === "command-bar" ? { height } : { height: 0 }) as DOMRect;
    });
    const view = await open();
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--command-bar-h")).toBe("119px"); // rounded up
    height = 152; // the bar grows into a sheet
    act(() => observers.forEach((o) => o.cb()));
    expect(root.style.getPropertyValue("--command-bar-h")).toBe("152px");
    view.unmount();
    expect(root.style.getPropertyValue("--command-bar-h")).toBe("");
    vi.restoreAllMocks();
  });

  it("on a wide screen the variable is never set", async () => {
    stubMedia(false);
    await open();
    expect(document.documentElement.style.getPropertyValue("--command-bar-h")).toBe("");
  });

  it("the body pads its bottom by that variable (so the last card, the panels and the footer scroll fully above the bar)", () => {
    expect(readFileSync("src/app/globals.css", "utf8")).toMatch(/body \{[^}]*padding-bottom: var\(--command-bar-h, 0px\)/);
  });
});

describe("the theatre cards on a phone", () => {
  it("are a two-column grid of compact cards (8px padding, one line each for the nation, the owner and the soldiers), at least 44px to tap, and 96px at most on phones", async () => {
    stubMedia(true);
    await open();
    const list = screen.getByRole("list", { name: "Countries" });
    expect(list.className).toContain("grid-cols-2");
    expect(list.className).toContain("gap-2");
    const theatre = src("src/components/board/Theatre.tsx");
    expect(theatre).toContain("p-2");
    expect(theatre).toContain("min-h-11");
    expect(theatre).toContain("lg:min-h-24"); // the 96px minimum only from 1024px
    expect(theatre).not.toMatch(/[^:]min-h-24/);
    const card = list.querySelector('[data-code="ZA"]') as HTMLElement;
    expect(card.querySelectorAll("h3, span.truncate").length).toBeGreaterThanOrEqual(1);
    expect(within(card).getByText("1 SOLDIER")).toBeInTheDocument();
  });
});

describe("the header on the board page", () => {
  const header = async (signedIn: boolean) => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <SiteHeader />
      </AuthProvider>,
    );
    await act(async () => {
      fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null);
      await vi.advanceTimersByTimeAsync(0);
    });
  };

  it("is one row on a phone: wordmark, SOUND and one small account control (no stacked third row)", async () => {
    await header(false);
    const bar = screen.getByRole("banner").firstElementChild as HTMLElement;
    expect(bar.className).toContain("flex-nowrap");
    expect(bar.className).not.toMatch(/(^|\s)flex-wrap/);
    expect(bar.className).toContain("py-2"); // 44px controls + 16px = 60px, under 64px
    const account = screen.getByRole("navigation", { name: "Account" });
    expect(within(account).getByRole("link", { name: "Log in" })).toBeInTheDocument();
    expect(within(account).getByRole("link", { name: "Sign up" }).className).toContain("max-md:hidden"); // shown again from 768px
  });

  it("signed in, the name is kept for screen readers and only Log out shows on a phone", async () => {
    await header(true);
    const account = screen.getByRole("navigation", { name: "Account" });
    expect(account.querySelector("span")!.className).toContain("max-md:sr-only");
    expect(within(account).getByRole("button", { name: /log out/i })).toBeInTheDocument();
  });

  it("every other page keeps the two-row header", async () => {
    pathname.value = "/";
    await header(false);
    expect((screen.getByRole("banner").firstElementChild as HTMLElement).className).toContain("flex-wrap");
    expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Sign up" }).className).not.toContain("max-md:hidden");
  });

  it("the round and the turn read as one small line on a phone, followed by the turn-order track", async () => {
    stubMedia(true);
    await open();
    const h1 = screen.getByRole("heading", { name: "Round 2" });
    expect(h1.className).toContain("max-md:text-sm");
    expect(h1.className).toContain("max-md:font-mono");
    const turn = screen.getByText("> YOUR TURN");
    expect(turn.className).toContain("max-md:text-xs");
    expect(turn.compareDocumentPosition(screen.getByTestId("turn-track-block")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("no horizontal scroll", () => {
  it("nothing in the board or the compact bar uses a viewport-wide or fixed wide box, and grid children can shrink", () => {
    for (const f of ["BoardScreen", "CommandPanel", "Theatre", "Stepper", "BattlePanel", "Section"]) {
      expect(src(`src/components/board/${f}.tsx`), f).not.toMatch(/\bw-screen\b|\bmin-w-\[|(?<![\w-])w-\[\d{3,}px\]|overflow-x-(auto|scroll)/);
    }
    expect(src("src/components/board/BoardScreen.tsx")).toContain("min-w-0");
  });
});
