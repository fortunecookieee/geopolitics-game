// @vitest-environment jsdom
import "./helpers/dom";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CenteredMain } from "@/components/layout/CenteredMain";

// Inner pages fill the screen: the body is a screen tall, the main area grows, short pages centre (DESIGN.md "Page layout").
// jsdom has no layout engine, so these check the classes that make it so, plus the rule against anything wider than a phone.

const src = (path: string) => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("the shared layout", () => {
  it("the page body is at least one screen tall (100dvh) and a column, so the footer sits at the bottom", () => {
    const layout = src("src/app/layout.tsx");
    expect(layout).toMatch(/<body className="relative min-h-dvh flex flex-col"/);
  });

  it("CenteredMain grows (flex-1), centres from 768px up with 32px or more above and below, and top-aligns on phones", () => {
    render(<CenteredMain>hello</CenteredMain>);
    const main = screen.getByTestId("centered-main");
    const cls = main.className.split(/\s+/);
    for (const c of ["flex", "flex-1", "flex-col", "items-center", "justify-start", "md:justify-center", "py-8", "w-full"]) expect(cls, c).toContain(c);
    expect(cls).not.toContain("justify-center"); // not centred on phones: the keyboard must not hide the submit button
    expect(main.firstElementChild!.className).toMatch(/max-w-md/);
    expect(main.className).not.toMatch(/overflow-x|w-screen|min-w-\[/);
  });

  it("log in, sign up and the placeholder game page use it; the landing page does not change", () => {
    for (const f of ["src/app/login/page.tsx", "src/app/signup/page.tsx", "src/components/newgame/CampaignPlaceholder.tsx", "src/app/games/[id]/page.tsx"]) {
      expect(src(f), f).toContain("<CenteredMain");
    }
    expect(src("src/app/page.tsx")).not.toContain("CenteredMain");
  });
});

describe("/new-game", () => {
  const screenSrc = src("src/components/newgame/NewGameScreen.tsx");
  const pickerSrc = src("src/components/newgame/CountryPicker.tsx");

  it("the nation list grows with the screen between 360px and 720px on tablets and desktops, and is 60dvh at most on phones; it scrolls in its own box", () => {
    expect(pickerSrc).toContain("md:max-h-[clamp(22.5rem,calc(100dvh-26rem),45rem)]");
    expect(pickerSrc).toContain("max-h-[60dvh]");
    expect(pickerSrc).toMatch(/overflow-y-auto/);
    expect(pickerSrc).not.toMatch(/overflow-x-(auto|scroll)/);
  });

  it("the right column stays at the top on desktop; on phones the start bar sticks to the bottom with safe-area padding", () => {
    expect(screenSrc).toContain("lg:sticky");
    expect(screenSrc).toContain("lg:top-[calc(var(--header-h)+1rem)]");
    expect(screenSrc).toContain("max-lg:contents"); // so the bar's sticky container is the whole page, not the column
    expect(screenSrc).toMatch(/max-lg:sticky max-lg:bottom-0/);
    expect(screenSrc).toContain("env(safe-area-inset-bottom)");
  });

  it("nothing is wider than a 360px phone: no viewport-width or fixed wide boxes in the screens", () => {
    for (const code of [screenSrc, pickerSrc, src("src/components/layout/CenteredMain.tsx"), src("src/components/newgame/CampaignPlaceholder.tsx")]) {
      expect(code).not.toMatch(/\bw-screen\b|\bmin-w-\[|(?<![\w-])w-\[\d{3,}px\]|\bwidth: ?\d{3,}px/);
    }
    expect(screenSrc).toContain("min-w-0"); // grid children may shrink instead of pushing the page wider
  });
});
