import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OWNER_COLORS, ownerColor } from "@/lib/ownerColors";
import { DITHER_BACKGROUND, DITHER_WAVE } from "@/components/BackgroundDither";
import { RADAR_COLOR } from "@/components/landing/RadarScope";
import { colourDistance, contrast } from "./helpers/contrast";

const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
function token(name: string): string {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(root);
  if (!m) throw new Error(`Token --${name} is missing from :root in globals.css`);
  return m[1].toLowerCase();
}

const SURFACES = ["bg", "surface-1", "surface-2", "surface-3"] as const;

describe("owner colours", () => {
  it("are ten, all distinct, and the human (slot 0) is gold", () => {
    expect(OWNER_COLORS).toHaveLength(10);
    expect(new Set(OWNER_COLORS).size).toBe(10);
    expect(OWNER_COLORS[0]).toBe(token("gold"));
  });

  it("are at least 10 apart from each other and from every interface colour (DESIGN.md section 2)", () => {
    const interfaceColours = ["phosphor", "orange", "danger", "text", "grey", "muted", "control-border", "dither-wave"].map((n) => [n, token(n)] as const);
    for (let i = 0; i < OWNER_COLORS.length; i++) {
      for (let j = i + 1; j < OWNER_COLORS.length; j++) {
        expect(colourDistance(OWNER_COLORS[i], OWNER_COLORS[j]), `${OWNER_COLORS[i]} vs ${OWNER_COLORS[j]}`).toBeGreaterThanOrEqual(10);
      }
      for (const [name, hex] of interfaceColours) {
        expect(colourDistance(OWNER_COLORS[i], hex), `${OWNER_COLORS[i]} vs --${name}`).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it("each pass 4.5:1 on surface-1", () => {
    for (const colour of OWNER_COLORS) expect(contrast(colour, token("surface-1")), colour).toBeGreaterThanOrEqual(4.5);
  });

  it("match --owner-1 to --owner-10 in globals.css", () => {
    OWNER_COLORS.forEach((colour, i) => expect(token(`owner-${i + 1}`)).toBe(colour));
  });

  it("refuse a slot outside 0 to 9", () => {
    expect(ownerColor(9)).toBe("#ae8c3e");
    expect(() => ownerColor(10)).toThrow(RangeError);
    expect(() => ownerColor(-1)).toThrow(RangeError);
  });
});

describe("colour tokens (DESIGN.md section 2)", () => {
  it("the warm off-white text keeps 7:1 on black and 4.5:1 on every surface and on the plates behind landing text", () => {
    expect(contrast(token("text"), token("bg"))).toBeGreaterThanOrEqual(7);
    for (const bg of SURFACES) expect(contrast(token("text"), token(bg)), bg).toBeGreaterThanOrEqual(7);
    const mix = (fg: string, back: string, a: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * a + parseInt(back.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("");
    const brightestBackground = mix(token("dither-wave"), token("bg"), 0.9);
    expect(contrast(token("text"), mix(token("surface-1"), brightestBackground, 0.97))).toBeGreaterThanOrEqual(7); // the 97% plates
    expect(contrast(token("text"), mix(token("surface-1"), "#ffffff", 0.98))).toBeGreaterThanOrEqual(7); // the metal card's plate over white
  });

  it("text colours pass AA (4.5:1) on every surface", () => {
    for (const fg of ["text", "muted", "grey", "phosphor"]) {
      for (const bg of SURFACES) expect(contrast(token(fg), token(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("orange (the owner's muted amber #c86019) passes AA text on --bg and --surface-1, and 3:1 as a UI colour on all four surfaces", () => {
    expect(token("orange")).toBe("#c86019");
    for (const bg of ["bg", "surface-1"]) expect(contrast(token("orange"), token(bg)), bg).toBeGreaterThanOrEqual(4.5);
    for (const bg of SURFACES) expect(contrast(token("orange"), token(bg)), bg).toBeGreaterThanOrEqual(3);
  });

  it("orange text is documented as only for --bg and --surface-1 (it is 4.41:1 on surface-2 and 4.02:1 on surface-3)", () => {
    expect(contrast(token("orange"), token("surface-2"))).toBeLessThan(4.5);
    expect(readFileSync("DESIGN.md", "utf8")).toMatch(/orange text[^\n]*only[^\n]*`--bg`[^\n]*`--surface-1`/i);
  });

  it("error text (danger) passes AA on the panels it appears on", () => {
    for (const bg of ["bg", "surface-1", "surface-2"]) expect(contrast(token("danger"), token(bg)), bg).toBeGreaterThanOrEqual(4.5);
  });

  it("control borders reach 3:1 on every surface", () => {
    for (const bg of SURFACES) expect(contrast(token("control-border"), token(bg)), bg).toBeGreaterThanOrEqual(3);
  });

  it("text on a solid accent fill passes AA", () => {
    for (const fill of ["phosphor", "gold", "orange", "danger", "grey"]) expect(contrast(token("on-fill"), token(fill)), fill).toBeGreaterThanOrEqual(4.5);
  });

  it("--faint is documented as non-essential: it fails AA on surface-2 and surface-3", () => {
    expect(contrast(token("faint"), token("surface-2"))).toBeLessThan(4.5);
  });

  it("panel borders (--line-strong) reach 3:1 on all four surfaces", () => {
    for (const bg of SURFACES) expect(contrast(token("line-strong"), token(bg)), bg).toBeGreaterThanOrEqual(3);
  });

  it("the background Dither waves are --dither-wave on --bg (the owner's olive nudged toward grey), never bright phosphor or orange", () => {
    expect(token("dither-wave")).toBe("#9cae86");
    expect(DITHER_WAVE).toBe(token("dither-wave"));
    expect(DITHER_BACKGROUND).toBe(token("bg"));
    for (const name of ["phosphor", "orange", "gold", "danger"]) expect(DITHER_WAVE).not.toBe(token(name));
  });

  it("the radar keeps its original bright green #0bd937 (not the calmer interface green)", () => {
    expect(RADAR_COLOR).toBe("#0bd937");
    expect(RADAR_COLOR).not.toBe(token("phosphor"));
  });

  it("the interface green is the calmer terminal green #1bac3d (owner, 2026-10-27; it was #0bd937)", () => {
    expect(token("phosphor")).toBe("#1bac3d");
  });

  it("the calmer green keeps 4.5:1 as text on black and on every surface, and black text on a green SIGN UP button is 4.5:1 or better", () => {
    for (const bg of SURFACES) expect(contrast(token("phosphor"), token(bg)), bg).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("on-fill"), token("phosphor"))).toBeGreaterThanOrEqual(4.5);
  });

  it("nothing rounded: every radius token is 0", () => {
    const radii = [...css.matchAll(/--radius-[\w]+:\s*([^;]+);/g)];
    expect(radii.length).toBeGreaterThan(0);
    for (const [, value] of radii) expect(value.trim()).toBe("0");
  });
});
