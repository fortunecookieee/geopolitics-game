import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast } from "./helpers/contrast";

// DESIGN.md 9.16: glass panels (the footer, the floating header). Text must keep 4.5:1 over the BRIGHTEST dither pixel.
const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(root)![1];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v * t + b[i] * (1 - t)); // t of a, the rest of b

const strength = Number(/--bg-strength:\s*([\d.]+)/.exec(css)![1]);
const alpha = Number(/--glass-alpha:\s*(\d+)%/.exec(css)![1]) / 100;
// the brightest background pixel: a full-strength wave pixel at the page's --bg-strength over --bg (the page fade only darkens it)
const brightest = mix(rgb(token("dither-wave")), rgb(token("bg")), strength);
const glass = hex(mix(rgb(token("surface-1")), brightest, alpha));

describe("glass panels", () => {
  it("text keeps at least 4.5:1 on the glass over the brightest dither pixel (the lowest value is orange, the footer's headings)", () => {
    const values = Object.fromEntries(["text", "muted", "orange", "phosphor", "grey"].map((n) => [n, contrast(token(n), glass)]));
    for (const [name, value] of Object.entries(values)) expect(value, `--${name} on ${glass}`).toBeGreaterThanOrEqual(4.5);
    expect(Math.min(...Object.values(values))).toBeLessThan(4.7); // pin the lowest: orange, 4.6:1
  });

  it("is a blurred translucent panel with a -webkit- prefix and a solid fallback", () => {
    const glassRule = /@utility glass \{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(glassRule).toMatch(/-webkit-backdrop-filter: blur\(var\(--glass-blur, 10px\)\)/);
    expect(glassRule).toMatch(/\n  backdrop-filter: blur\(var\(--glass-blur, 10px\)\)/);
    expect(glassRule).toMatch(/@supports not[\s\S]*background: var\(--surface-1\)/);
    expect(glassRule).toMatch(/inset 0 1px 0/); // the inner top highlight
  });
});

describe("the footer", () => {
  const footer = readFileSync("src/components/footer/SiteFooter.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("is a glass panel with no solid black strip: no bg-bg, no full-width border", () => {
    expect(footer).toContain('data-testid="footer-panel" className="glass');
    expect(footer).not.toMatch(/<footer[^>]*(bg-bg|border-t|bg-black)/);
  });
  it("the page fade is positioned against the body, so it runs under the footer and ends in no line", () => {
    expect(readFileSync("src/app/layout.tsx", "utf8")).toMatch(/<body className="relative /);
    expect(readFileSync("src/app/page.tsx", "utf8")).not.toMatch(/<main className="relative/);
  });
});

describe("the header bar (solid, 9.29)", () => {
  const header = readFileSync("src/components/header/SiteHeader.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("is one sticky, full-width, solid dark bar: opaque fill, a thin bottom border, no blur and no floating box margins", () => {
    const cls = /<header[^>]*className="([^"]+)"/.exec(header)![1];
    for (const c of ["header-bar", "sticky", "top-0", "w-full"]) expect(cls.split(" "), c).toContain(c);
    expect(cls).not.toMatch(/\bmx-|md:mx-|top-3|md:top-4|max-w-|bg-surface|border-b|glass|blur/);
    const bar = /@utility header-bar \{([\s\S]*?)\n\}\n/.exec(css)![1];
    expect(bar).toMatch(/background: var\(--surface-1\);/); // fully opaque: nothing shows through
    expect(bar).toMatch(/border-bottom: 1px solid/);
    expect(bar).not.toMatch(/(^|\s)border:|backdrop-filter|color-mix\(in srgb, var\(--surface-1\)/);
  });
  it("the row inside lines up with the page content: the same centred 1280px container and side padding", () => {
    const row = /<div className=\{`relative ([^`]*)`\}/.exec(header)![1];
    for (const c of ["mx-auto", "max-w-[1280px]", "px-4", "md:px-6", "lg:px-8"]) expect(row.split(" "), c).toContain(c);
    const board = readFileSync("src/components/board/BoardScreen.tsx", "utf8");
    for (const c of ["mx-auto", "max-w-[1280px]", "px-4", "md:px-6", "lg:px-8"]) expect(board, c).toContain(c);
  });
  it("scroll padding covers the bar, so #how-it-works is not hidden under it", () => {
    expect(css).toMatch(/--header-h: 120px;/); // phones: two rows (about 113px) + a gap
    expect(css).toMatch(/--header-h: 72px;/); // 768px and up: one row (about 57px) + a gap
  });
  it("text on the solid bar keeps 4.5:1 (the bar is --surface-1, so the page behind it cannot change that)", () => {
    expect(contrast(token("text"), token("surface-1"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("muted"), token("surface-1"))).toBeGreaterThanOrEqual(4.5);
  });
});
