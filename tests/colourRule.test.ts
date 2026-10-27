import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrast } from "./helpers/contrast";

// The four-colour rule (DESIGN.md section 1): black backgrounds and grey structure, phosphor green for the player and
// everything interactive, orange for attacks, warnings and the system voice. Two functional exceptions: danger red
// (errors and losses only) and gold (the human and the winner's row only). No blue in the interface.
const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
const tokens = Object.fromEntries([...root.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()]));
const token = (name: string) => {
  if (!tokens[name]) throw new Error(`--${name} missing from :root`);
  return tokens[name];
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}
const files = sourceFiles("src")
  .filter((f) => !/Dither\.tsx$|Radar\.tsx$/.test(f))
  .map((f) => ({ f, text: readFileSync(f, "utf8") }));
const using = (needle: RegExp) => files.filter(({ text }) => needle.test(text)).map(({ f }) => f);

function hue(hex: string): { h: number; s: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(max + min - 1)) };
}
const spread = (hex: string) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...v) - Math.min(...v);
};
const SURFACES = ["bg", "surface-1", "surface-2", "surface-3"];

describe("the four-colour rule", () => {
  it("there is no --ice and no --silver token, and nothing in src uses them", () => {
    expect(tokens).not.toHaveProperty("ice");
    expect(tokens).not.toHaveProperty("silver");
    expect(using(/--ice\b|--silver\b|--color-ice\b|--color-silver\b|\b(text|bg|border|ring|outline)-(ice|silver)\b/)).toEqual([]);
  });

  it("no interface token is blue (hue 180 to 260 degrees); only the owner colours may be", () => {
    for (const [name, hex] of Object.entries(tokens)) {
      if (name.startsWith("owner-")) continue;
      const { h, s } = hue(hex);
      const blue = s > 0.08 && h >= 180 && h <= 260;
      expect(blue, `--${name} ${hex} (hue ${Math.round(h)})`).toBe(false);
    }
  });

  it("azure survives only as an owner colour", () => {
    expect(Object.entries(tokens).filter(([n, v]) => !n.startsWith("owner-") && hue(v).h >= 180 && hue(v).h <= 260 && hue(v).s > 0.08)).toEqual([]);
    expect(tokens["owner-4"]).toBe("#19affe");
  });

  it("the surfaces and every grey are neutral: at most 3 levels of green tint", () => {
    for (const name of [...SURFACES, "text", "muted", "faint", "grey", "line", "line-strong", "control-border"]) {
      expect(spread(token(name)), `--${name} ${token(name)}`).toBeLessThanOrEqual(3);
    }
  });

  it("the grey token exists, and the focus ring, text selection and ring mapping all use it", () => {
    expect(token("grey")).toBe("#c5c8c6");
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline: 2px solid var\(--grey\)/);
    expect(css).toMatch(/::selection\s*\{[^}]*background: var\(--grey\)/);
    expect(css).toContain("--color-ring: var(--grey)");
    expect(css).toContain("--color-primary: var(--phosphor)");
  });

  it("grey passes AA text contrast on every surface and 3:1 as a focus ring", () => {
    for (const bg of SURFACES) {
      expect(contrast(token("grey"), token(bg)), bg).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token("muted"), token(bg)), bg).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token("line-strong"), token(bg)), bg).toBeGreaterThanOrEqual(3);
      expect(contrast(token("control-border"), token(bg)), bg).toBeGreaterThanOrEqual(3);
    }
  });

  it("gold is used only for the human (the owner colour); nothing else in src uses it yet", () => {
    expect(using(/\bgold\b|--gold/).sort()).toEqual([join("src", "app", "globals.css"), join("src", "lib", "ownerColors.ts")].sort());
  });

  it("DESIGN.md states the rule and names danger red and gold as functional exceptions", () => {
    const design = readFileSync("DESIGN.md", "utf8");
    expect(design).toMatch(/four colours/i);
    expect((design.match(/functional exception/gi) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(design).toMatch(/danger[^\n]*errors and losses only/i);
    expect(design).toMatch(/gold[^\n]*winner's row/i);
    expect(design).not.toMatch(/--ice|--silver/);
  });
});

describe("the two decorative accents, --amber and --lime (DESIGN.md: third documented exception)", () => {
  const zone = (f: string) => /src[\\/]components[\\/](landing|victory)[\\/]/.test(f);

  it("exist as tokens, are not blue, and carry no meaning in the game", () => {
    expect(tokens.amber).toBe("#ffb000");
    expect(tokens.lime).toBe("#b6f23a");
  });

  it("are used only by landing and victory components (and the stylesheet and the hero background palette that define them)", () => {
    const allowed = (f: string) => zone(f) || f.endsWith("globals.css") || f.endsWith("DitherBackdrop.tsx");
    const offenders = using(/\b(amber|lime)\b|--amber|--lime/).filter((f) => !allowed(f));
    expect(offenders).toEqual([]);
  });

  it("the shared HUD pieces never name them: they take a colour variable from the page that uses them", () => {
    for (const f of ["src/components/hud/HudPanel.tsx", "src/components/hud/SegmentedBar.tsx", "src/components/hud/StatusLine.tsx", "src/components/ui/button.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/\b(amber|lime)\b/);
    }
  });

  it("bright green (--phosphor) is at most about a third of the landing page's accent colours, so the page does not read as one colour", () => {
    const landing = files.filter(({ f }) => zone(f));
    const count = (re: RegExp) => landing.reduce((n, { text }) => n + (text.match(re) ?? []).length, 0);
    const green = count(/\bphosphor\b/g);
    const others = count(/\b(amber|lime|orange)\b/g);
    expect(green).toBeGreaterThan(0);
    expect(green / (green + others)).toBeLessThanOrEqual(0.4);
  });

  it("DESIGN.md documents them as a third exception: decorative, landing and victory only, never on game screens", () => {
    const design = readFileSync("DESIGN.md", "utf8");
    expect(design).toMatch(/third[^\n]*exception/i);
    expect(design).toMatch(/--amber/);
    expect(design).toMatch(/--lime/);
    expect(design).toMatch(/decorative[^\n]*landing and victory/i);
  });
});
