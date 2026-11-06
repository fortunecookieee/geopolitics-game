// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiceFace, Die, isFace, pipsOf, TUMBLE_MS, TUMBLE_STEPS, TUMBLE_STEP_MS, tumbleFace } from "@/components/board/DiceFace";
import { BattlePanel } from "@/components/board/BattlePanel";
import { battleOf, displayOf } from "@/lib/board";
import { ev, makeGame, resetSeq } from "./helpers/boardFixtures";

let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("DiceFace", () => {
  it("draws the right number of pips on each of the six faces", () => {
    for (const [face, pips] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6]] as const) {
      const { container, unmount } = render(<DiceFace value={face} role="attacker" />);
      expect(container.querySelectorAll("rect"), `face ${face}`).toHaveLength(pips);
      expect(container.querySelector("svg")).toHaveAttribute("data-face", String(face));
      unmount();
    }
  });
  it("lays the pips out like a real die (centre on 1, 3 and 5; diagonal pairs on 2; two columns of three on 6)", () => {
    const at = (face: number) => pipsOf(face).map(([x, y]) => `${x},${y}`).sort();
    expect(at(1)).toEqual(["10,10"]);
    expect(at(2)).toEqual(["16,16", "4,4"]);
    expect(at(3)).toEqual(["10,10", "16,16", "4,4"]);
    expect(at(5)).toContain("10,10");
    expect(at(4)).not.toContain("10,10");
    expect(at(6)).toHaveLength(6);
    expect(at(6)).not.toContain("10,10");
  });
  it("is pixel style: square pips and sharp edges, near-white pips on a dark body", () => {
    const { container } = render(<DiceFace value={6} role="defender" />);
    expect(container.querySelector("svg")).toHaveAttribute("shape-rendering", "crispEdges");
    for (const r of container.querySelectorAll("rect")) {
      expect(r.getAttribute("width")).toBe(r.getAttribute("height"));
      expect(r.getAttribute("class")).toContain("fill-text");
    }
    expect(container.querySelector("polygon")!.getAttribute("class")).toContain("fill-surface-3");
  });
  it("the attacker's die has a green edge and the defender's a muted grey one", () => {
    const a = render(<DiceFace value={3} role="attacker" />).container.querySelector("polygon")!;
    expect(a.getAttribute("class")).toContain("stroke-phosphor");
    const d = render(<DiceFace value={3} role="defender" />).container.querySelectorAll("polygon")[0]!;
    expect(d.getAttribute("class")).toContain("stroke-muted-foreground");
  });
  it("an impossible value is a blank die, never a made-up face", () => {
    expect(isFace(0)).toBe(false);
    expect(isFace(7)).toBe(false);
    expect(isFace(2.5)).toBe(false);
    expect(pipsOf(9)).toEqual([]);
  });
});

describe("the tumble settles on the server's value", () => {
  it("cycles faces for the first steps and is exactly the server value from the last step on", () => {
    for (let value = 1; value <= 6; value++) {
      expect(tumbleFace(value, null)).toBe(value);
      expect(tumbleFace(value, TUMBLE_STEPS)).toBe(value);
      expect(tumbleFace(value, TUMBLE_STEPS + 3)).toBe(value);
      for (let step = 0; step < TUMBLE_STEPS; step++) expect(tumbleFace(value, step)).toBeGreaterThanOrEqual(1);
    }
    expect(new Set(Array.from({ length: TUMBLE_STEPS }, (_, s) => tumbleFace(3, s))).size).toBeGreaterThan(3); // it visibly cycles
    expect(TUMBLE_MS).toBe(490);
    expect(TUMBLE_MS).toBeLessThanOrEqual(500);
  });
  it("is deterministic: the tumble code has no randomness at all", () => {
    const code = readFileSync("src/components/board/DiceFace.tsx", "utf8");
    expect(code).not.toMatch(/Math\.random|crypto|getRandomValues|random\(/);
  });

  const face = (c: HTMLElement) => c.querySelector("svg")!.getAttribute("data-face");
  it("a die shown for the first time is settled at once (no tumble on a page load)", () => {
    const { container } = render(<Die value={4} role="attacker" />);
    expect(container.querySelector("[data-tumbling]")).toBeNull();
    expect(face(container)).toBe("4");
  });
  it("a die told to tumble cycles for about 500 ms, then settles on the value it was given and says so; the real number is always in the text", () => {
    const settled = vi.fn();
    const { container } = render(<Die value={2} role="attacker" tumble onSettled={settled} />);
    const el = () => container.querySelector("[data-die]") as HTMLElement;
    expect(el().getAttribute("data-tumbling")).toBe("true");
    expect(el().textContent).toBe("2"); // screen readers get the real value from the first moment
    act(() => void vi.advanceTimersByTime(TUMBLE_STEP_MS * 3));
    expect(el().getAttribute("data-tumbling")).toBe("true");
    expect(settled).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(TUMBLE_MS));
    expect(settled).toHaveBeenCalledTimes(1);
    expect(face(container)).toBe("2");
  });
  it("under reduced motion the settled face shows straight away, with no tumble", () => {
    reduced = true;
    const { container } = render(<Die value={5} role="defender" tumble />);
    expect(container.querySelector("[data-tumbling]")).toBeNull();
    expect(face(container)).toBe("5");
  });
});

describe("the Battle panel", () => {
  const roll = (seq: number, pairings: { attackerDie: number; defenderDie: number; winner: string }[]) =>
    ev("battle_round", { attackerCode: "DE", defenderCode: "BR", pairings, attackerBefore: 5, attackerAfter: 4, defenderBefore: 3, defenderAfter: 3, attackerLosses: 1, defenderLosses: 0, outcome: "continues" }, { actorId: "p3", seq });
  const open = () => {
    resetSeq(0);
    return [ev("attack_started", { attackerCode: "DE", defenderCode: "BR" }, { actorId: "p3" })];
  };
  const g = makeGame();
  const panel = (events: ReturnType<typeof open>) => (
    <BattlePanel battle={battleOf(events)} game={g} display={displayOf(g)} humanTurn />
  );

  it("shows attacker and defender dice side by side with the server's numbers, the winner edge and the Lost text", () => {
    const events = [...open(), roll(2, [{ attackerDie: 6, defenderDie: 2, winner: "attacker" }, { attackerDie: 1, defenderDie: 5, winner: "defender" }])];
    render(panel(events));
    const tiles = screen.getByTestId("dice").querySelectorAll("[data-pair]");
    expect(tiles).toHaveLength(2);
    const [first, second] = tiles as unknown as HTMLElement[];
    expect(first.querySelector('[data-die="attacker"] svg')).toHaveAttribute("data-face", "6");
    expect(first.querySelector('[data-die="defender"] svg')).toHaveAttribute("data-face", "2");
    expect(second.querySelector('[data-die="attacker"] svg')).toHaveAttribute("data-face", "1");
    expect(second.querySelector('[data-die="defender"] svg')).toHaveAttribute("data-face", "5");
    expect(first.className).toContain("var(--phosphor)"); // the existing winner edge on the tile
    expect(second.className).toContain("var(--orange)");
    expect(first.querySelector('[data-die="attacker"] polygon')!.getAttribute("class")).toContain("stroke-phosphor");
    expect(first.querySelector('[data-die="defender"] polygon')!.getAttribute("class")).toContain("stroke-muted-foreground");
    expect(screen.getByTestId("ATK-lost")).toHaveTextContent("Lost 1 soldier");
    expect(screen.getByTestId("DEF-lost")).toHaveTextContent("Lost none");
  });
  it("a roll that arrives later tumbles, then shows exactly what the server sent", () => {
    const first = [...open(), roll(2, [{ attackerDie: 6, defenderDie: 2, winner: "attacker" }])];
    const { rerender } = render(panel(first));
    expect(screen.getByTestId("dice").querySelector("[data-tumbling]")).toBeNull();
    const second = [...first, roll(3, [{ attackerDie: 3, defenderDie: 3, winner: "tie" }])];
    rerender(panel(second));
    expect(screen.getByTestId("dice").querySelectorAll("[data-tumbling]")).toHaveLength(2);
    act(() => void vi.advanceTimersByTime(TUMBLE_MS + 10));
    const tile = screen.getByTestId("dice").querySelector("[data-pair]") as HTMLElement;
    expect(tile.querySelector('[data-die="attacker"] svg')).toHaveAttribute("data-face", "3");
    expect(tile.querySelector('[data-die="defender"] svg')).toHaveAttribute("data-face", "3");
    expect(screen.getByTestId("dice").querySelector("[data-tumbling]")).toBeNull();
  });
  it("the board still decides nothing: no randomness anywhere in the panel or the die", () => {
    for (const f of ["BattlePanel", "DiceFace"]) expect(readFileSync(`src/components/board/${f}.tsx`, "utf8"), f).not.toMatch(/Math\.random|DiceRoller|BattleEngine/);
  });
});

describe("the Roll button", () => {
  it("has a small die icon (hidden from screen readers) next to its label", () => {
    const code = readFileSync("src/components/board/CommandPanel.tsx", "utf8");
    expect(code).toMatch(/primary\.key === "roll"[\s\S]*<DiceFace value=\{5\}/);
  });
  it("the dice sound is untouched", () => {
    expect(readFileSync("src/lib/sfx.ts", "utf8")).toContain("diceRoll: rattle");
  });
});
