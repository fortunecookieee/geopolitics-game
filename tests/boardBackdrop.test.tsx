// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { contrast } from "./helpers/contrast";

vi.mock("@/components/board/BoardScreen", () => ({ BoardScreen: () => null }));
vi.mock("@/components/hud/SegmentedBar", () => ({ SegmentedBar: () => null }));

const css = readFileSync("src/app/globals.css", "utf8");
const rule = /@utility board-backdrop \{([\s\S]*?)\n\}\n/.exec(css)![1];
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toLowerCase();
const hex = (v: number[]) => "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

describe("the game board background (DESIGN.md 9.37)", () => {
  it("is plain server markup, behind /games/[id] only, and aria-hidden", async () => {
    const { default: GamePage } = await import("@/app/games/[id]/page");
    const html = renderToString(GamePage({ params: Promise.resolve({ id: "g1" }) }));
    expect(html).toContain('data-testid="board-backdrop"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("board-backdrop");
    expect(html).toMatch(/<div[^>]*data-testid="board-backdrop"[^>]*><\/div>/); // the static dither is an empty div: CSS only, no canvas
    expect(html).toContain('data-testid="game-grainient"'); // the live Grainient layer (DESIGN.md 9.38) is plain markup too, over it
    for (const other of ["src/app/page.tsx", "src/app/games/page.tsx", "src/app/games/[id]/victory/page.tsx", "src/app/new-game/page.tsx", "src/app/layout.tsx"]) {
      expect(readFileSync(other, "utf8"), other).not.toContain("board-backdrop");
    }
  });
  it("is fixed, static and cheap: no animation, transition, filter, blur, blend mode or WebGL", () => {
    expect(rule).toMatch(/position: fixed;\s*inset: 0;/);
    expect(rule).toMatch(/pointer-events: none;/);
    expect(rule).not.toMatch(/animation|transition|filter|blur|mix-blend|will-change|backdrop/);
    const board = readFileSync("src/app/games/[id]/page.tsx", "utf8");
    expect(board).not.toMatch(/Dither|canvas|WebGL/);
  });
  it("is a 4px grid of green dots (--dither-wave) shown through soft blobs, with a vignette and a darker centre column", () => {
    expect(rule).toContain("background-size: 4px 4px");
    expect(rule).toContain("var(--dither-wave)");
    expect((rule.match(/ellipse [^)]* at \d+% \d+%, #000, transparent 75%/g) ?? []).length).toBeGreaterThanOrEqual(6); // four blobs, in both mask properties
    expect(rule).toMatch(/&::after \{[\s\S]*ellipse 26% 62% at 50% 46%[\s\S]*transparent 45%/);
  });
  it("is left out when printing or when reduced data is asked for", () => {
    expect(rule).toMatch(/@media print \{\s*display: none;/);
    expect(rule).toMatch(/@media \(prefers-reduced-data: reduce\) \{\s*display: none;/);
  });
  it("is very dark and low contrast, and text keeps 4.5:1 or better on its brightest possible pixel (no shading assumed)", () => {
    const alpha = Number(/--board-dot-alpha:\s*([\d.]+)/.exec(rule)![1]);
    expect(alpha).toBeLessThanOrEqual(0.2);
    const bg = rgb(token("bg"));
    const wave = rgb(token("dither-wave"));
    const brightest = hex(bg.map((b, i) => b + alpha * (wave[i] - b))); // a dot at full strength over the page black; vignette and centre shade only darken it
    for (const name of ["text", "muted", "grey", "phosphor", "orange"]) expect(contrast(token(name), brightest), `--${name} on ${brightest}`).toBeGreaterThanOrEqual(4.5);
    // and the page itself barely changes: the brightest pixel is close to the black it sits on
    expect(contrast(brightest, token("bg"))).toBeLessThan(1.5);
  });
  it("changes no colour token and adds none", () => {
    expect(rule).not.toMatch(/--[a-z-]+:\s*#/);
    expect([...rule.matchAll(/#[0-9a-fA-F]{3,6}\b/g)].every((m) => m[0] === "#000")).toBe(true); // the only hex is the black of the mask
  });
});
