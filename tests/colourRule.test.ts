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
  .filter((f) => !/(^|[\\/])(Dither|Radar|ReflectiveCard)\.tsx$|[\\/]vendor[\\/]/.test(f))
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

  it("the surfaces and every grey are neutral (at most 3 levels of tint); only the warm text colour is allowed 6", () => {
    for (const name of [...SURFACES, "muted", "faint", "grey", "line", "line-strong", "control-border"]) {
      expect(spread(token(name)), `--${name} ${token(name)}`).toBeLessThanOrEqual(3);
    }
    // The one deliberate exception (owner, 2026-10-27): the text colour is a warm off-white, a little warmer than the greys.
    expect(token("text")).toBe("#d6d6d0");
    expect(spread(token("text"))).toBeLessThanOrEqual(6);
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

describe("no extra accent colours (owner decision 2026-10-27)", () => {
  const zone = (f: string) => /src[\\/]components[\\/](landing|victory)[\\/]/.test(f);

  it("there is no --amber and no --lime token, and nothing in src uses either name", () => {
    expect(tokens).not.toHaveProperty("amber");
    expect(tokens).not.toHaveProperty("lime");
    expect(css).not.toMatch(/--amber|--lime|color-amber|color-lime/);
    expect(using(/--amber|--lime|\b(text|bg|border)-(amber|lime)\b|hl-amber|hl-lime/)).toEqual([]);
  });

  it("DESIGN.md lists only the two functional exceptions (danger and gold), with no amber or lime token", () => {
    const design = readFileSync("DESIGN.md", "utf8");
    expect(design).not.toMatch(/`--amber`|`--lime`/);
    expect(design).not.toMatch(/third[^\n]*exception/i);
    expect(design).toMatch(/no other exceptions/i);
  });

  it("bright green is at most about a third of the landing page's coloured elements", () => {
    const landing = files.filter(({ f }) => zone(f));
    const count = (re: RegExp) => landing.reduce((n, { text }) => n + (text.match(re) ?? []).length, 0);
    const green = count(/\b(text|border|bg)-phosphor\b|hl-phosphor|var\(--phosphor\)/g);
    const coloured = green + count(/\b(text|border|bg)-(grey|muted-foreground|orange|on-fill|text)\b|var\(--orange\)/g);
    expect(green).toBeGreaterThan(0);
    expect(green / coloured).toBeLessThanOrEqual(0.36);
  });

  it("on the landing page orange is the hero's one primary button (StartButton); the small labels are near-white, nothing else is orange", () => {
    const landing = [...files.filter(({ f }) => zone(f)), { f: "src/app/page.tsx", text: readFileSync("src/app/page.tsx", "utf8") }];
    const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    const text = landing.map(({ text }) => strip(text)).join("\n");
    const hero = strip(readFileSync("src/components/landing/LandingHero.tsx", "utf8"));
    // The only orange button is "> Start a campaign" in the hero (to /new-game when signed in, to the sign-up page otherwise).
    expect(text.match(/variant="attack"/g) ?? []).toHaveLength(0);
    expect((hero.match(/<StartButton/g) ?? []).length).toBe(1);
    expect(hero).toContain('"/new-game" : "/signup"');
    const button = strip(readFileSync("src/components/landing/StartButton.tsx", "utf8"));
    expect(button).toContain('tint="var(--fill-action)"');
    expect(button).toContain('textColor="var(--on-action)"');
    expect(button).not.toMatch(/#[0-9a-fA-F]{3,6}\b/); // tokens only; the vendor resolves them for the canvas
    expect(text.replace(/<LabelChip[\s\S]*?<\/LabelChip>/g, "")).not.toMatch(/\[--cut-fill:var\(--orange\)\]|\bbg-orange\b/); // no orange panel or fill
    expect(text).not.toMatch(/glow-orange/); // the titles are the warm off-white (owner, 2026-10-27), with green highlighted words
    for (const f of ["LandingHero", "HeroStrip", "HeroGlobe", "LabelChip"]) expect(strip(readFileSync(`src/components/landing/${f}.tsx`, "utf8")), f).not.toMatch(/\btext-orange\b|var\(--orange\)/);
    expect(strip(readFileSync("src/components/landing/HowItWorks.tsx", "utf8"))).not.toMatch(/orange/); // the step cards are green pixels on dark; orange stays the one button
  });

  it("the orange tags are readable, and light up on hover: orange on --bg at rest, --on-fill on orange when lit, with a glow", () => {
    expect(contrast(token("orange"), token("bg"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("on-fill"), token("orange"))).toBeGreaterThanOrEqual(4.5);
    const glow = /@utility tag-glow \{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(glow).toMatch(/&:hover \.hud-tag-host \{\s*filter: drop-shadow/);
    expect(glow).toMatch(/&:hover \.hud-tag \{\s*--cut-fill: var\(--tag\);\s*color: var\(--on-fill\);/);
  });
});
