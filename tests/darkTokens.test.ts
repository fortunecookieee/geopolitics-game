import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The colour tokens are frozen: changing one is a design decision (DESIGN.md), so it must fail here first.
const globals = readFileSync("src/app/globals.css", "utf8");
const block = (css: string, open: RegExp) => open.exec(css)![1];
const tokensOf = (body: string) => Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].replace(/\s*\/\*.*$/, "").trim()]));
const dark = tokensOf(block(globals, /:root\s*\{([\s\S]*?)\n\}/));

describe("the colour tokens", () => {
  it("every colour token has exactly the value it had when they were frozen", () => {
    const before: Record<string, string> = {
      bg: "#070707", "surface-1": "#0d0e0e", "surface-2": "#151716", "surface-3": "#1d201f", text: "#d6d6d0", muted: "#a8aba9", faint: "#777a78",
      grey: "#c5c8c6", phosphor: "#1bac3d", orange: "#c86019", gold: "#f0d947", danger: "#ff5a4d", line: "#2d2f2e", "line-strong": "#696b69",
      "control-border": "#7c7f7d", "on-fill": "#050505", "dither-wave": "#9cae86", "bg-strength": "0.9",
      "owner-1": "#f0d947", "owner-2": "#df6df8", "owner-3": "#00f9db", "owner-4": "#19affe", "owner-5": "#a39adf", "owner-6": "#f3a3bb",
      "owner-7": "#e7b375", "owner-8": "#98b224", "owner-9": "#ff33a0", "owner-10": "#ae8c3e",
    };
    for (const [name, value] of Object.entries(before)) expect(dark[name], `--${name}`).toBe(value);
  });

  it("the button tokens resolve to the colours the buttons always had", () => {
    expect(dark["fill-primary"]).toBe("var(--phosphor)");
    expect(dark["edge-primary"]).toBe("var(--phosphor)");
    expect(dark["on-primary"]).toBe("var(--on-fill)");
    expect(dark["fill-action"]).toBe("var(--orange)");
    expect(dark["edge-action"]).toBe("var(--orange)");
    expect(dark["on-action"]).toBe("var(--on-fill)");
  });

});
