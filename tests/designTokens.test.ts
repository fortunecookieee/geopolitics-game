import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OWNER_COLORS, ownerColor } from "@/lib/ownerColors";
import { BACKDROP_COLORS } from "@/components/GradientBackdrop";
import { RADAR_COLOR } from "@/components/landing/RadarScope";
import { contrast } from "./helpers/contrast";

const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
function token(name: string): string {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(root);
  if (!m) throw new Error(`Token --${name} is missing from :root in globals.css`);
  return m[1].toLowerCase();
}

const SURFACES = ["bg", "surface-1", "surface-2", "surface-3"] as const;

describe("owner colours", () => {
  it("are ten, all distinct, and the human (slot 0) is lime", () => {
    expect(OWNER_COLORS).toHaveLength(10);
    expect(new Set(OWNER_COLORS).size).toBe(10);
    expect(OWNER_COLORS[0]).toBe(token("lime"));
  });

  it("each pass 4.5:1 on surface-1", () => {
    for (const colour of OWNER_COLORS) expect(contrast(colour, token("surface-1")), colour).toBeGreaterThanOrEqual(4.5);
  });

  it("match --owner-1 to --owner-10 in globals.css", () => {
    OWNER_COLORS.forEach((colour, i) => expect(token(`owner-${i + 1}`)).toBe(colour));
  });

  it("refuse a slot outside 0 to 9", () => {
    expect(ownerColor(9)).toBe("#4f86ff");
    expect(() => ownerColor(10)).toThrow(RangeError);
    expect(() => ownerColor(-1)).toThrow(RangeError);
  });
});

describe("colour tokens (DESIGN.md section 2)", () => {
  it("text colours pass AA (4.5:1) on every surface", () => {
    for (const fg of ["text", "muted", "ice", "lime", "silver", "orange"]) {
      for (const bg of SURFACES) expect(contrast(token(fg), token(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("error text (danger) passes AA on the panels it appears on", () => {
    for (const bg of ["bg", "surface-1", "surface-2"]) expect(contrast(token("danger"), token(bg)), bg).toBeGreaterThanOrEqual(4.5);
  });

  it("control borders reach 3:1 on every surface", () => {
    for (const bg of SURFACES) expect(contrast(token("control-border"), token(bg)), bg).toBeGreaterThanOrEqual(3);
  });

  it("text on a solid accent fill passes AA", () => {
    for (const fill of ["ice", "orange", "lime", "danger"]) expect(contrast(token("on-fill"), token(fill)), fill).toBeGreaterThanOrEqual(4.5);
  });

  it("--faint is documented as non-essential: it fails AA on surface-2 and surface-3", () => {
    expect(contrast(token("faint"), token("surface-2"))).toBeLessThan(4.5);
  });

  it("the Gradient ASCII backdrop colours are the owner's four, as written in DESIGN.md 9.7", () => {
    expect([...BACKDROP_COLORS]).toEqual(["#84a5db", "#f6f8ff", "#a5d8ff", "#94a3b8"]);
    expect(readFileSync("DESIGN.md", "utf8")).toContain('colors=["#84a5db","#f6f8ff","#a5d8ff","#94a3b8"]');
  });

  it("the radar colour is the --ice token", () => {
    expect(RADAR_COLOR).toBe(token("ice"));
  });

  it("nothing rounded: every radius token is 0", () => {
    const radii = [...css.matchAll(/--radius-[\w]+:\s*([^;]+);/g)];
    expect(radii.length).toBeGreaterThan(0);
    for (const [, value] of radii) expect(value.trim()).toBe("0");
  });
});
