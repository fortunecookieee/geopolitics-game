// @vitest-environment jsdom
import "./helpers/dom";
import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { PlayersPanel } from "@/components/board/PlayersPanel";
import { Theatre } from "@/components/board/Theatre";
import { displayOf, homeCodes, type GameView } from "@/lib/board";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";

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
