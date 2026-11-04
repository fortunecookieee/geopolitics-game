// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { BOOT_SCRIPT, setBootGate } from "@/lib/bootGate";

const read = (p: string) => readFileSync(p, "utf8");

afterEach(() => {
  document.documentElement.removeAttribute("data-boot");
  window.history.pushState({}, "", "/");
});

describe("the boot state stays on the landing page", () => {
  it("the head script sets nothing on /games/[id], /new-game or any other route", () => {
    for (const path of ["/games/abc123", "/new-game", "/games", "/login"]) {
      window.history.pushState({}, "", path);
      window.sessionStorage.clear();
      new Function(BOOT_SCRIPT)();
      expect(document.documentElement.hasAttribute("data-boot")).toBe(false);
    }
  });
  it("setBootGate refuses to set the state off the landing page, but always clears it", () => {
    window.history.pushState({}, "", "/games/abc123");
    setBootGate("pending");
    setBootGate("leaving");
    expect(document.documentElement.hasAttribute("data-boot")).toBe(false);
    document.documentElement.setAttribute("data-boot", "pending"); // left over from the landing page
    setBootGate(null);
    expect(document.documentElement.hasAttribute("data-boot")).toBe(false);
  });
  it("no component sets inert or edits body/html overflow from outside its own markup", () => {
    const files = ["src/components/landing/BootScreen.tsx", "src/components/board/BoardScreen.tsx", "src/components/board/GlobePanel.tsx", "src/app/layout.tsx"];
    for (const f of files) expect(read(f), f).not.toMatch(/setAttribute\(\s*["']inert|body\.style\.overflow|documentElement\.style\.overflow/);
  });
});

describe("the game page can scroll", () => {
  const css = read("src/app/globals.css");
  const rule = (selector: RegExp) => [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${selector.source}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join("\n");

  it("html and body never set overflow, a fixed height or overscroll in the stylesheet", () => {
    for (const block of [rule(/html/), rule(/body/)]) expect(block).not.toMatch(/overflow|overscroll|(?<![-\w])height:/);
  });
  it("the root layout does not lock the page", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toMatch(/<body className="[^"]*min-h-dvh/);
    expect(layout).not.toMatch(/overflow-hidden|h-screen|(?<!min-)h-dvh|overscroll/);
  });
  it("the board page container and the globe panel have no fixed height, overflow lock or overscroll lock", () => {
    const board = read("src/components/board/BoardScreen.tsx");
    const main = board.match(/<main[^>]*className=\{?[`"]([^`"]*)/)?.[1] ?? "";
    expect(main).not.toMatch(/overflow|h-screen|(?<!min-)h-dvh|\bh-full\b|overscroll/);
    expect(board).not.toMatch(/<main[^>]*overflow/);
    const globe = read("src/components/board/GlobePanel.tsx");
    expect(globe).not.toMatch(/overflow-hidden|h-screen|(?<!min-)h-dvh|overscroll|touch-none|touch-action|wheel|preventDefault/);
    // the only scrolling boxes on the board are small inner lists, and they hand the scroll back to the page at their ends
    for (const f of ["src/components/board/EventFeed.tsx"]) expect(read(f)).toMatch(/overflow-y-auto/);
  });
});
