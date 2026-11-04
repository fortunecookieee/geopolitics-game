// @vitest-environment jsdom
import "./helpers/dom";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HudPanel } from "@/components/hud/HudPanel";
import { MetalPanel } from "@/components/hud/MetalPanel";

const css = readFileSync("src/app/globals.css", "utf8");
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
const hex = (n: string) => new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`, "i").exec(root)![1].toLowerCase();
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const TEXT = { text: lum(rgb(hex("text"))), muted: lum(rgb(hex("muted"))), green: lum(rgb(hex("phosphor"))), orange: lum(rgb(hex("orange"))) };

describe("the CSS metal panels: worst-case brightness, recomputed from the CSS values", () => {
  const alpha = (re: RegExp, source: string) => Number(re.exec(source)![1]);
  const panel = /@utility metal-panel \{([\s\S]*?)\n\}/.exec(css)![1];
  const sheen = /@utility metal-sheen \{([\s\S]*?)\n\}\n@utility/.exec(css)![1];
  const glare = /@utility metal-glare \{([\s\S]*?)\n\}/.exec(css)![1];
  const grain = alpha(/repeating-linear-gradient\(90deg, rgb\(255 255 255 \/ ([\d.]+)\)/, panel);
  const sheenA = alpha(/linear-gradient\(100deg, transparent 35%, rgb\(255 255 255 \/ ([\d.]+)\)/, sheen);
  const glareA = alpha(/radial-gradient\(circle 180px.*?rgb\(255 255 255 \/ ([\d.]+)\)/, glare);

  // The brightest case: the base at its lightest (--surface-2; the gradient runs from --surface-2 to the darker --surface-1),
  // with the grain, the sheen and the glare all at their peak and all on top of each other (white over, in sRGB, as CSS does).
  const over = (c: number[], a: number) => c.map((x) => x * (1 - a) + 255 * a);
  const worst = over(over(over(rgb(hex("surface-2")), grain), sheenA), glareA);
  const worstL = lum(worst);

  it("has the values the design says: grain 1.5%, sheen 3%, glare 5%, an 8-second sheen", () => {
    expect([grain, sheenA, glareA]).toEqual([0.015, 0.03, 0.05]);
    expect(sheen).toContain("animation: metal-sheen 8s linear infinite");
  });

  it("the brightest the surface can get is 43/255 (L 0.025)", () => {
    expect(worst.map(Math.round)).toEqual([43, 44, 44]);
    expect(worstL).toBeLessThan(0.0284);
  });

  it("every text colour that sits on a metal panel keeps 4.5:1 against that worst case (off-white 9.6, muted 6.0, green 4.7)", () => {
    expect(ratio(TEXT.text, worstL)).toBeGreaterThanOrEqual(7);
    expect(ratio(TEXT.muted, worstL)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(TEXT.green, worstL)).toBeGreaterThanOrEqual(4.5);
  });

  it("amber text would fail on the metal (3.4:1), which is why amber labels are black chips there", () => {
    expect(ratio(TEXT.orange, worstL)).toBeLessThan(4.5);
    const chip = readFileSync("src/components/landing/LabelChip.tsx", "utf8");
    expect(chip).toContain("[--cut-fill:var(--bg)]");
    expect(chip).toContain("text-text"); // the label chips are near-white on black now (orange is kept for the hero's primary button)
    expect(ratio(TEXT.text, lum(rgb(hex("bg"))))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the CSS panels create no WebGL context and no extra effects", () => {
  it("MetalPanel and HudPanel never call getContext, and use no canvas, mix-blend-mode, backdrop-filter or animation loop", () => {
    for (const f of ["src/components/hud/MetalPanel.tsx", "src/components/hud/HudPanel.tsx"]) {
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^import .*$/gm, "");
      expect(src, f).not.toMatch(/getContext|<canvas|webgl|mix-blend|backdrop-filter|setInterval/i);
    }
    const pieces = ["metal-panel", "metal-sheen", "metal-glare"].map((n) => new RegExp(`@utility ${n} \\{([\\s\\S]*?)\\n\\}`).exec(css)![1]).join("\n");
    expect(pieces).not.toMatch(/mix-blend-mode|backdrop-filter|filter:/);
  });

  it("WebGL is only in the vendor files: the background, the radar, the (now unused) reflective card and the start button's light", () => {
    const sourceFiles = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? sourceFiles(join(dir, n)) : [join(dir, n)]));
    const users = sourceFiles("src").filter((f) => /\.tsx?$/.test(f) && /getContext\(['"]webgl2?['"]/.test(readFileSync(f, "utf8")));
    expect(users.map((f) => f.replace(/\\/g, "/")).sort()).toEqual(["src/components/Dither.tsx", "src/components/Radar.tsx", "src/components/ReflectiveCard.tsx", "src/components/vendor/SpecularButton.tsx", "src/components/webgl.ts"]);
    // webgl.ts only probes (one throwaway context, released at once); the other three draw: 3 live contexts.
    expect(readFileSync("src/components/webgl.ts", "utf8")).toContain("loseContext");
    expect(existsSync("src/components/Dither.tsx") && existsSync("src/components/Radar.tsx") && existsSync("src/components/ReflectiveCard.tsx")).toBe(true);
  });
});

describe("metal panels in use, opt-in", () => {
  it("MetalPanel keeps the cut corners and renders the sheen and glare layers hidden from screen readers", () => {
    render(
      <MetalPanel cut="lg" index={2}>
        body
      </MetalPanel>,
    );
    const panel = screen.getByText("body").closest(".metal-panel") as HTMLElement;
    expect(panel.className).toContain("cut-lg");
    expect(panel.style.getPropertyValue("--i")).toBe("2");
    expect(panel.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2);
    expect(panel.querySelector(".metal-sheen")).not.toBeNull();
    expect(panel.querySelector(".metal-glare")).not.toBeNull();
  });

  it("HudPanel is flat by default (game screens decide later) and metal only when asked", () => {
    const { container, rerender } = render(<HudPanel label="[ 01 ] A">x</HudPanel>);
    expect(container.querySelector(".metal-panel")).toBeNull();
    expect(container.querySelector(".scanlines")).not.toBeNull();
    rerender(
      <HudPanel label="[ 01 ] A" metal index={3}>
        x
      </HudPanel>,
    );
    const panel = container.querySelector(".metal-panel") as HTMLElement;
    expect(panel.className).toContain("cut-md"); // cut corners kept
    expect(panel.querySelectorAll('[data-corner]')).toHaveLength(4); // the notches kept
    expect(container.querySelector(".hud-tag")).not.toBeNull(); // the label tag kept
    expect(panel.querySelector(".metal-sheen")).not.toBeNull();
  });

  it("the landing blocks are metal: three step cards, radar frame, section title; the footer is one glass panel (owner, 2026-10-28)", () => {
    const read = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const hero = read("src/components/landing/LandingHero.tsx");
    expect(hero).not.toMatch(/MetalPanel/); // the hero text sits straight on the dither (DESIGN.md 9.30)
    expect(hero).not.toMatch(/Briefing/); // the briefing box was removed (DESIGN.md 9.28)
    const how = read("src/components/landing/HowItWorks.tsx");
    expect((how.match(/<MetalPanel/g) ?? []).length).toBe(1); // the section title
    expect((how.match(/\bmetal\b/g) ?? []).length).toBe(2); // the step cards (mapped) and the radar frame
    const footer = read("src/components/footer/SiteFooter.tsx");
    expect(footer).not.toMatch(/MetalPanel|metal-panel|\bmetal\b|LabelChip/); // plain black, amber headings straight on it
    expect(footer).toContain("glass");
    expect(footer).toMatch(/text-orange mb-2/); // amber headings on the glass (4.6:1 over the brightest dither)
  });
});

describe("the pointer glare and the reduced-motion rules", () => {
  let reduced = false;
  type Io = { cb: IntersectionObserverCallback; el: Element };
  let observers: Io[] = [];
  beforeEach(() => {
    reduced = false;
    observers = [];
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        cb: IntersectionObserverCallback;
        constructor(cb: IntersectionObserverCallback) {
          this.cb = cb;
        }
        observe(el: Element) {
          observers.push({ cb: this.cb, el });
        }
        disconnect() {}
        unobserve() {}
      },
    );
  });
  afterEach(() => vi.restoreAllMocks());

  const panelWithRect = () => {
    const panel = document.querySelector(".metal-panel") as HTMLElement;
    panel.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 100, right: 210, bottom: 120, x: 10, y: 20, toJSON() {} });
    return { panel, glare: panel.querySelector(".metal-glare") as HTMLElement };
  };

  it("the glare follows the mouse over a metal panel (--mx, --my, --glare on the glare layer) and clears when the pointer leaves it", () => {
    render(
      <MetalPanel>
        <p>inside</p>
      </MetalPanel>,
    );
    const { panel, glare } = panelWithRect();
    act(() => void screen.getByText("inside").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 60, clientY: 70, pointerType: "mouse" })));
    expect(glare.style.getPropertyValue("--mx")).toBe("50px");
    expect(glare.style.getPropertyValue("--my")).toBe("50px");
    expect(glare.style.getPropertyValue("--glare")).toBe("1");
    act(() => void panel.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" })));
    expect(glare.style.getPropertyValue("--glare")).toBe("0");
  });

  it("on touch the glare appears on press and goes away on release (a finger does not hover)", () => {
    render(
      <MetalPanel>
        <p>inside</p>
      </MetalPanel>,
    );
    const { panel, glare } = panelWithRect();
    const inside = screen.getByText("inside");
    act(() => void inside.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 30, clientY: 30, pointerType: "touch" })));
    expect(glare.style.getPropertyValue("--glare")).toBe(""); // a touch move alone does nothing
    act(() => void inside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 30, clientY: 30, pointerType: "touch" })));
    expect(glare.style.getPropertyValue("--glare")).toBe("1");
    act(() => void panel.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch" })));
    expect(glare.style.getPropertyValue("--glare")).toBe("0");
  });

  it("reduced motion: nothing is attached (still surface), and the CSS hides the sheen and glare layers", () => {
    reduced = true;
    render(
      <MetalPanel>
        <p>inside</p>
      </MetalPanel>,
    );
    const { glare } = panelWithRect();
    act(() => void screen.getByText("inside").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 30, clientY: 30, pointerType: "mouse" })));
    expect(glare.style.getPropertyValue("--glare")).toBe("");
    expect(observers).toHaveLength(0); // no observer either
    for (const name of ["metal-sheen", "metal-glare"]) {
      const util = new RegExp(`@utility ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css)![1];
      expect(util, name).toMatch(/prefers-reduced-motion: reduce\) \{\s*display: none;/);
    }
  });

  it("the sheen pauses when its panel is off screen and runs when it is on screen; the global hidden-tab rule pauses it too", () => {
    render(
      <MetalPanel>
        <p>inside</p>
      </MetalPanel>,
    );
    const sheen = document.querySelector(".metal-sheen") as HTMLElement;
    const panel = document.querySelector(".metal-panel") as Element;
    const report = (isIntersecting: boolean) =>
      act(() => {
        for (const o of observers.filter((x) => x.el === panel)) o.cb([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
      });
    expect(sheen).not.toHaveAttribute("data-offscreen"); // what the server renders
    report(false);
    expect(sheen).toHaveAttribute("data-offscreen");
    report(true);
    expect(sheen).not.toHaveAttribute("data-offscreen");
    const util = /@utility metal-sheen \{([\s\S]*?)\n\}\n@utility/.exec(css)![1];
    expect(util).toMatch(/&\[data-offscreen\]::before \{\s*animation-play-state: paused;/);
    expect(css).toMatch(/html\[data-page-hidden\] \*::before[\s\S]*?animation-play-state: paused !important/);
  });
});

describe("hydration safety (the bug: a global script set data-offscreen on server-rendered panels before React hydrated them)", () => {
  it("server HTML, then hydration with the panel off screen, makes no hydration error and then pauses the sheen", async () => {
    const { renderToString } = await import("react-dom/server");
    const { hydrateRoot } = await import("react-dom/client");
    const tree = (
      <HudPanel label="[ 01 ] A" metal index={2}>
        text
      </HudPanel>
    );
    const html = renderToString(tree);
    expect(html).not.toContain("data-offscreen"); // the server never renders it
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const seen: Array<{ cb: IntersectionObserverCallback; el: Element }> = [];
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        cb: IntersectionObserverCallback;
        constructor(cb: IntersectionObserverCallback) {
          this.cb = cb;
        }
        observe(el: Element) {
          seen.push({ cb: this.cb, el });
        }
        disconnect() {}
      },
    );
    const errors = vi.spyOn(console, "error");
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, tree);
    });
    await act(async () => {
      for (const o of seen) o.cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(errors).not.toHaveBeenCalled();
    expect(container.querySelector(".metal-sheen")).toHaveAttribute("data-offscreen");
    act(() => root.unmount());
    container.remove();
  });

  it("no script outside a component changes server-rendered panels: there is no global metal listener any more", () => {
    expect(existsSync("src/components/hud/MetalGlare.tsx")).toBe(false);
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).not.toMatch(/MetalGlare/);
    const layers = readFileSync("src/components/hud/MetalPanel.tsx", "utf8");
    expect(layers).not.toMatch(/setAttribute|document\.querySelector/);
  });
});
