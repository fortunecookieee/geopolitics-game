// @vitest-environment jsdom
import "./helpers/dom";
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeFromUrl } from "@/components/ThemeFromUrl";
import { DITHER_BACKGROUND, DITHER_WAVE, SOFT_CLUB_DITHER_BACKGROUND, SOFT_CLUB_DITHER_WAVE } from "@/components/BackgroundDither";
import { contrast } from "./helpers/contrast";

// The experimental soft-club theme (DESIGN.md 9.16): reversible, URL-switched, and the dark theme must not change.

const globals = readFileSync("src/app/globals.css", "utf8");
const soft = readFileSync("src/app/soft-club.css", "utf8");
const block = (css: string, open: RegExp) => open.exec(css)![1];
const tokensOf = (body: string) => Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].replace(/\s*\/\*.*$/, "").trim()]));
const dark = tokensOf(block(globals, /:root\s*\{([\s\S]*?)\n\}/));
const light = tokensOf(block(soft, /:root\[data-theme="soft-club"\]\s*\{([\s\S]*?)\n\}/));

describe("the default (dark) tokens are unchanged", () => {
  it("every colour token has exactly the value it had before the experiment", () => {
    const before: Record<string, string> = {
      bg: "#070707", "surface-1": "#0d0e0e", "surface-2": "#151716", "surface-3": "#1d201f", text: "#d6d6d0", muted: "#a8aba9", faint: "#777a78",
      grey: "#c5c8c6", phosphor: "#1bac3d", orange: "#c86019", gold: "#f0d947", danger: "#ff5a4d", line: "#2d2f2e", "line-strong": "#696b69",
      "control-border": "#7c7f7d", "on-fill": "#050505", "dither-wave": "#9cae86", "bg-strength": "0.9",
      "owner-1": "#f0d947", "owner-2": "#df6df8", "owner-3": "#00f9db", "owner-4": "#19affe", "owner-5": "#a39adf", "owner-6": "#f3a3bb",
      "owner-7": "#e7b375", "owner-8": "#98b224", "owner-9": "#ff33a0", "owner-10": "#ae8c3e",
    };
    for (const [name, value] of Object.entries(before)) expect(dark[name], `--${name}`).toBe(value);
  });

  it("the new button tokens resolve to the colours the buttons always had", () => {
    expect(dark["fill-primary"]).toBe("var(--phosphor)");
    expect(dark["edge-primary"]).toBe("var(--phosphor)");
    expect(dark["on-primary"]).toBe("var(--on-fill)");
    expect(dark["fill-action"]).toBe("var(--orange)");
    expect(dark["edge-action"]).toBe("var(--orange)");
    expect(dark["on-action"]).toBe("var(--on-fill)");
  });

  it("every rule in soft-club.css is inside :root[data-theme=\"soft-club\"], so without the switch none of it applies", () => {
    const css = soft.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...css.matchAll(/(^|\})\s*([^{}@]+)\{/gm)].map((m) => m[2].trim()).filter((s) => !/^\d+%|^from|^to/.test(s));
    expect(selectors.length).toBeGreaterThan(8);
    for (const s of selectors) for (const part of s.split(",")) expect(part.trim(), part).toMatch(/^:root\[data-theme="soft-club"\]/);
  });
});

describe("the switch", () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    window.history.replaceState(null, "", "/");
  });

  it("?theme=soft-club turns it on for this visit; nothing is saved", () => {
    window.history.replaceState(null, "", "/?theme=soft-club");
    render(<ThemeFromUrl />);
    expect(document.documentElement.dataset.theme).toBe("soft-club");
    expect(Object.keys(localStorage)).toEqual([]);
    expect(document.cookie).toBe("");
  });

  it("without the parameter nothing changes, and ?theme=dark switches it off", () => {
    render(<ThemeFromUrl />);
    expect(document.documentElement.dataset.theme).toBeUndefined();
    document.documentElement.dataset.theme = "soft-club";
    window.history.replaceState(null, "", "/?theme=dark");
    render(<ThemeFromUrl />);
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("an unknown theme name does nothing", () => {
    window.history.replaceState(null, "", "/?theme=banana");
    render(<ThemeFromUrl />);
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("the layout loads the theme file after globals.css and mounts the switch", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout.indexOf('"./soft-club.css"')).toBeGreaterThan(layout.indexOf('"./globals.css"'));
    expect(layout).toContain("<ThemeFromUrl />");
  });
});

describe("the soft-club tokens", () => {
  it("use the owner's palette", () => {
    expect(light.bg).toBe("#f4f6f8");
    expect(light["fill-primary"]).toContain("#258deb");
    expect(light["fill-action"]).toContain("#ff852e");
    expect(light.chrome).toBe("#aeb8c3");
    expect(light.ice).toBe("#b9dff5");
    expect(light.text).toBe("#10243c"); // deep navy
  });

  it("all text is at least 4.5:1 on every surface it can sit on", () => {
    const surfaces = [light.bg, light["surface-1"], light["surface-2"], light["surface-3"], "#dde4eb" /* the darkest point of the silver panel */, light.ice];
    for (const surface of surfaces) {
      for (const name of ["text", "muted", "phosphor", "orange", "grey", "danger"]) {
        expect(contrast(light[name], surface), `--${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("button text is 4.5:1 on the darkest stop of each fill", () => {
    expect(contrast(light["on-primary"], "#258deb")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light["on-action"], "#ff852e")).toBeGreaterThanOrEqual(4.5);
  });

  it("input and control borders are 3:1 on the page and the surfaces", () => {
    for (const surface of [light.bg, light["surface-1"], light["surface-2"]]) {
      expect(contrast(light["control-border"], surface)).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(light["line-strong"], light.bg)).toBeGreaterThanOrEqual(3);
  });

  it("the Dither colour props match the tokens (the canvas cannot read CSS variables)", () => {
    expect(SOFT_CLUB_DITHER_BACKGROUND.toLowerCase()).toBe(light.bg);
    expect(SOFT_CLUB_DITHER_WAVE.toLowerCase()).toBe(light.ice);
    expect(light["dither-wave"]).toBe(SOFT_CLUB_DITHER_WAVE.toLowerCase());
    expect(DITHER_WAVE).toBe(dark["dither-wave"]);
    expect(DITHER_BACKGROUND).toBe(dark.bg);
  });

  it("the campaign card keeps the dark theme's text colours, because the WebGL card stays graphite", () => {
    const card = block(soft, /\.campaign-card\s*\{([\s\S]*?)\n\}/);
    const t = tokensOf(card);
    expect(t.text).toBe(dark.text);
    expect(t.muted).toBe(dark.muted);
  });

  it("the glass is lighter and whiter, with a chrome edge; it adds no second backdrop-filter", () => {
    expect(soft).toMatch(/--glass-alpha: 70%/);
    expect(soft).not.toMatch(/backdrop-filter/); // the blur comes from the shared glass recipe
  });
});
