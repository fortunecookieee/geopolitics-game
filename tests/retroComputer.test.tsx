// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CommentaryPanel } from "@/components/board/CommentaryPanel";
import { namesOf, type BoardEvent } from "@/lib/board";
import { contrast } from "./helpers/contrast";
import { ev, makeGame, resetSeq } from "./helpers/boardFixtures";

const css = readFileSync("src/app/globals.css", "utf8");
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toLowerCase();
const retro = (name: string) => new RegExp(`--retro-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toLowerCase();

// ---------------------------------------------------------------- colours (OKLab x100)

const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
function oklab(hex: string): number[] {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const distance = (a: string, b: string) => 100 * Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));
const owners = [...css.matchAll(/--(owner-\d+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()] as const);
const rule = (name: string) => new RegExp(`@utility ${name} \\{([\\s\\S]*?)\\n\\}\\n`).exec(css)![1];

describe("the monitor's colours", () => {
  const colours = ["body-hi", "body", "bezel", "keys", "knob", "grille", "screen"] as const;
  it("every colour of the computer is 10 or more (OKLab x100) from every owner colour, and the cream is 10 or more from sand", () => {
    expect(owners).toHaveLength(10);
    for (const name of colours) for (const [owner, hex] of owners) expect(distance(retro(name), hex), `${name} ${retro(name)} vs ${owner} ${hex}`).toBeGreaterThanOrEqual(10);
    expect(distance(retro("body"), token("owner-7"))).toBeGreaterThanOrEqual(10); // sand #e7b375
    expect(distance(retro("body-hi"), token("owner-7"))).toBeGreaterThanOrEqual(10);
  });
  it("records the nearest (the numbers the report quotes): the cream is 10.6 from sand, so no cooler grey was needed", () => {
    expect(distance(retro("body"), token("owner-7"))).toBeCloseTo(10.6, 0);
    expect(distance(retro("body-hi"), token("owner-7"))).toBeCloseTo(13.5, 0);
  });
  it("adds no colour token and changes none (the colours are local to the retro rules)", () => {
    const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
    expect(root).not.toContain("--retro");
    expect(css.match(/--retro-body-hi:/g)).toHaveLength(1);
  });
  it("the text on the screen keeps 4.5:1 or better: green, near-white, muted grey and the orange AI tag (on its black chip)", () => {
    const screen = retro("screen");
    for (const name of ["phosphor", "text", "muted", "grey"]) expect(contrast(token(name), screen), `--${name} on the screen`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("orange"), token("bg"))).toBeGreaterThanOrEqual(4.5);
  });
});

// ---------------------------------------------------------------- the CSS: only from 700px, CSS only, no movement

describe("the CSS", () => {
  it("the body, bezel and screen look only applies from 700px wide; below it the panel is plain", () => {
    for (const name of ["retro-body", "retro-bezel", "retro-screen"]) {
      const body = rule(name).replace(/^[\s\S]*?(?=@media)/, "");
      expect(body, name).toMatch(/^@media \(min-width: 700px\) \{/);
      expect(rule(name).replace(/--retro-[a-z-]+:[^;]+;/g, "").replace(/@media \(min-width: 700px\) \{[\s\S]*\}\s*$/, "").trim(), `${name} has no rule outside the media query`).toBe("");
    }
  });
  it("uses no image, no font and no animation or transition", () => {
    const all = ["retro-body", "retro-bezel", "retro-screen", "retro-grille", "retro-knob", "retro-light", "retro-keys"].map(rule).join("\n");
    expect(all).not.toMatch(/url\(|@font-face|font-family|animation|transition|filter|@keyframes/);
    expect(all).toContain("var(--orange)"); // the power light is the orange token
  });
  it("the only movement is the existing slow cursor, and reduced motion turns it off", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.cursor-block::after \{\s*animation: none;/);
  });
});

// ---------------------------------------------------------------- the component

const names = namesOf(makeGame());
const commentary = (text: string, source: "ai" | "template" = "ai"): BoardEvent[] => {
  resetSeq(0);
  return [ev("conquest", { attackerCode: "DE", defenderCode: "BR" }, { commentary: text, commentarySource: source })];
};
const panel = (events: BoardEvent[] = [], loading = false, gone = false) => render(<CommentaryPanel events={events} names={names} loading={loading} gone={gone} />);

describe("the commentary computer", () => {
  it("keeps the AI tag, the AI-WRITTEN label and the text as real text inside the screen", () => {
    panel(commentary("Germany storms Brazil in a surprise strike."));
    const screenEl = screen.getByTestId("commentary");
    expect(screenEl.className).toContain("retro-screen");
    expect(within(screenEl).getByText("AI")).toBeInTheDocument();
    expect(within(screenEl).getByText(/AI-WRITTEN/)).toBeInTheDocument();
    expect(within(screenEl).getByText("Germany storms Brazil in a surprise strike.")).toBeInTheDocument();
    expect(screenEl.closest('[aria-hidden="true"]')).toBeNull(); // nothing the person reads is hidden from screen readers
  });
  it("labels a non-AI line LOG", () => {
    panel(commentary("Brazil falls.", "template"));
    expect(screen.getByText(/· LOG/)).toBeInTheDocument();
  });
  it("only the decoration is aria-hidden: the grille, knobs, light and keyboard strip", () => {
    const { container } = panel(commentary("Hello."));
    const hidden = [...container.querySelectorAll('[aria-hidden="true"]')].map((el) => el.getAttribute("data-testid"));
    expect(hidden).toEqual(["retro-controls", "retro-keys"]);
    for (const id of ["retro-controls", "retro-keys"]) expect(container.querySelector(`[data-testid="${id}"]`)!.textContent).toBe("");
  });
  it("the decoration is not there below 700px (hidden until min-[700px]) and nothing in it can be focused or clicked", () => {
    const { container } = panel();
    for (const id of ["retro-controls", "retro-keys"]) {
      const el = container.querySelector(`[data-testid="${id}"]`) as HTMLElement;
      expect(el.className).toContain("hidden");
      expect(el.className).toMatch(/min-\[700px\]:(flex|block)/);
      expect(el.querySelectorAll("button, a, input, [tabindex]")).toHaveLength(0);
    }
  });
  it("a long text wraps and scrolls inside the screen (a maximum height, its own scroll), without growing the panel", () => {
    const long = "The armies of the north crossed the river at dawn, and ".repeat(40);
    panel(commentary(long));
    const screenEl = screen.getByTestId("commentary");
    expect(screenEl.className).toMatch(/max-h-56/);
    expect(screenEl.className).toContain("overflow-y-auto");
    const text = within(screenEl).getByText(/armies of the north/);
    expect(text.className).not.toMatch(/whitespace-nowrap|truncate/); // it wraps
  });
  it("with no commentary yet the screen shows a calm idle line and the slow cursor; loading and unavailable read as before", () => {
    const { container, rerender } = panel();
    expect(within(screen.getByTestId("commentary")).getByText(/NO COMMENTARY YET/)).toBeInTheDocument();
    expect(container.querySelector('[data-testid="cursor"]')).not.toBeNull();
    expect(screen.getByText("AI")).toBeInTheDocument();
    rerender(<CommentaryPanel events={[]} names={names} loading gone={false} />);
    expect(screen.getByText(/COMMENTARY LOADING/)).toBeInTheDocument();
    rerender(<CommentaryPanel events={[]} names={names} loading={false} gone />);
    expect(screen.getByText(/COMMENTARY UNAVAILABLE/)).toBeInTheDocument();
  });
  it("the text is in the green terminal style from 700px and the plain style below", () => {
    panel(commentary("Hello."));
    const p = screen.getByText("Hello.");
    expect(p.className).toContain("text-text");
    expect(p.className).toContain("min-[700px]:text-phosphor");
    expect(p.className).toContain("min-[700px]:font-mono");
  });
  it("the cursor is only after the idle line and is hidden below 700px", () => {
    const { container } = panel();
    const wrap = container.querySelector('[data-testid="cursor"]')!.parentElement!;
    expect(wrap.className).toContain("max-[699px]:hidden");
  });
});

// ---------------------------------------------------------------- shown from 700px (not folded away between 700 and 767px)

describe("the computer is shown from 700px wide", () => {
  const widthOf = (px: number) => (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query);
    return { matches: max ? px <= Number(max[1]) : false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false } as unknown as MediaQueryList;
  };
  const at = async (px: number, children: React.ReactNode, foldBelow700 = true) => {
    const original = window.matchMedia;
    window.matchMedia = widthOf(px);
    const { Section } = await import("@/components/board/Section");
    const view = render(<Section label="[ 05 ] Commentary" index={5} collapsedOnPhone foldBelow700={foldBelow700}>{children}</Section>);
    return { view, restore: () => { window.matchMedia = original; } };
  };
  const names = namesOf(makeGame());
  const panel = (events: BoardEvent[], gone = false) => <CommentaryPanel events={events} names={names} loading={false} gone={gone} />;

  it("at 720px, with no commentary yet, the panel is not folded into a closed details and the whole computer is there", async () => {
    const { view, restore } = await at(720, panel([]));
    expect(view.container.querySelector("details")).toBeNull();
    for (const id of ["commentary-frame", "commentary", "retro-controls", "retro-keys"]) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.getByTestId("commentary").textContent).toContain("NO COMMENTARY YET");
    restore();
  });
  it("at 1440px it also shows when the commentary is unavailable (a finished game has no new commentary)", async () => {
    const { view, restore } = await at(1440, panel([], true));
    expect(view.container.querySelector("details")).toBeNull();
    expect(screen.getByTestId("retro-keys")).toBeTruthy();
    expect(screen.getByTestId("commentary").textContent).toContain("COMMENTARY UNAVAILABLE");
    restore();
  });
  it("under 700px (a phone) it is still a folded section, as before", async () => {
    const { view, restore } = await at(600, panel([]));
    expect(view.container.querySelector("details")).not.toBeNull();
    restore();
  });
  it("the board uses foldBelow700 for the commentary, and the computer's rules start at 700px", () => {
    expect(readFileSync("src/components/board/BoardScreen.tsx", "utf8")).toMatch(/Commentary" index=\{5\} collapsedOnPhone foldBelow700/);
    expect(rule("retro-body")).toContain("min-width: 700px");
  });
});
