// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { brightestPixel, GAME_BG_VEIL_PERCENT, RESULT_BG_VEIL_PERCENT } from "@/lib/gameBackground";
import { contrast } from "./helpers/contrast";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const css = readFileSync("src/app/globals.css", "utf8");
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toLowerCase();
const hex = (v: number[]) => "#" + v.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("");
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v * (1 - t) + b[i] * t);

describe("the result page background (DESIGN.md 9.47)", () => {
  it("is the game screen's background: the static dither as plain markup and the Grainient layer over it, under all content", async () => {
    const { default: ResultPage } = await import("@/app/games/[id]/victory/page");
    const html = renderToString(ResultPage({ params: Promise.resolve({ id: "g1" }) }));
    expect(html).toContain('data-testid="board-backdrop"');
    expect(html).toContain('data-testid="game-grainient"');
    expect(html.indexOf("board-backdrop")).toBeLessThan(html.indexOf("centered-main")); // before the content, which paints over it
    expect(html).toContain('data-state="pending"');
    expect(readFileSync("src/app/games/[id]/victory/page.tsx", "utf8")).toContain('shade="result"'); // the server never says "live": the drawing starts after mount
  });
  it("adds no other effect: the page source uses only the shared background, no canvas of its own", () => {
    const page = readFileSync("src/app/games/[id]/victory/page.tsx", "utf8");
    expect(page).toContain("GameBackground");
    expect(page.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/Grainient|Dither|canvas|WebGL/);
  });
  it("the veil number in the code is the one in the stylesheet, and it is the game screen's plus four points", () => {
    const veil = /@utility result-shade \{[\s\S]*?linear-gradient\(color-mix\(in srgb, var\(--bg\) (\d+)%, transparent\)/.exec(css)!;
    expect(Number(veil[1])).toBe(RESULT_BG_VEIL_PERCENT);
    expect(RESULT_BG_VEIL_PERCENT).toBe(GAME_BG_VEIL_PERCENT + 4);
  });
  it("every text colour on the result page keeps 4.5:1 or better under the veil, on the brightest pixel the background can produce", () => {
    const eff = hex(mix(brightestPixel(), rgb(token("bg")), RESULT_BG_VEIL_PERCENT / 100));
    // text straight on the page: the heading and result line (text), the muted notes (muted, grey) and the links (phosphor)
    for (const name of ["text", "muted", "grey", "phosphor"]) expect(contrast(token(name), eff), `--${name} on ${eff}`).toBeGreaterThanOrEqual(4.5);
    // the LOSS heading is danger red at 54px: large text only needs 3:1, and gets more
    expect(contrast(token("danger"), eff)).toBeGreaterThanOrEqual(4.5);
  });
  it("the standings, statistics and the other panels are fully opaque, so nothing readable sits on the effect", () => {
    const metal = /@utility metal-panel \{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(metal).toMatch(/linear-gradient\(135deg, var\(--surface-2\) 0%, var\(--surface-1\) 52%, var\(--surface-2\) 100%\);\s*--cut-border/);
    const surface = rgb(token("surface-1"));
    const worst = hex(mix(surface, brightestPixel(), 0.1)); // even if a panel were only 90% opaque
    for (const name of ["text", "muted", "grey", "phosphor"]) expect(contrast(token(name), worst), `--${name} on ${worst}`).toBeGreaterThanOrEqual(4.5);
  });
});
