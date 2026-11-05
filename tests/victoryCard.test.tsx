// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VictoryScreen } from "@/components/victory/VictoryScreen";
import { ownerAliases } from "@/lib/ownerAlias";
import { CARD_TINT, qrMatrix, qrPath, QUIET_ZONE, resultUrl, seenKey } from "@/lib/victoryCard";
import { colourDistance, contrast } from "./helpers/contrast";
import { HUMAN, history, makeGame } from "./helpers/boardFixtures";

vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const css = readFileSync("src/components/victory/VictoryCard.css", "utf8");
const globals = readFileSync("src/app/globals.css", "utf8");
const cssVar = (name: string) => new RegExp(`--vc-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)![1].toLowerCase();

const game = (status: "won" | "lost") =>
  makeGame({ id: "g1abcdef-1234", status, isHumanTurn: false, winnerId: status === "won" ? HUMAN : "p4", result: { outcome: status, winnerId: status === "won" ? HUMAN : null, winnerName: status === "won" ? "Ada" : null, rounds: 6, conquests: 3, countriesConquered: [] } });

async function open(status: "won" | "lost" = "won", id = "g1abcdef-1234") {
  const g = { ...game(status), id };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes("/events") ? { events: history(), hasMore: false, nextAfterSeq: 0 } : { game: g }), { status: 200 })));
  const view = render(<VictoryScreen gameId={id} />);
  await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  return { view, g };
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
});

describe("the victory card dialog", () => {
  it("opens by itself once per game after a win, then only from the VICTORY CARD button", async () => {
    const first = await open();
    const dialog = screen.getByRole("dialog", { name: "Victory card" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(window.localStorage.getItem(seenKey("g1abcdef-1234"))).toBe("1");
    first.view.unmount();
    await open(); // viewed again: it does not pop up again
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByTestId("victory-card-button")));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("is remembered per game id: another game still opens it", async () => {
    window.localStorage.setItem(seenKey("other"), "1");
    await open("won", "fresh-game");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("still opens once when localStorage throws (a private window)", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const first = await open("won", "blocked-game");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    first.view.unmount();
    await open("won", "blocked-game");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); // remembered in memory for this visit
    vi.restoreAllMocks();
  });
  it("never opens, and has no button, on a loss", async () => {
    await open("lost");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("victory-card-button")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(seenKey("g1abcdef-1234"))).toBeNull();
  });
  it("closes with Esc, the close button and a click outside; the page cannot scroll while it is open; focus goes in and comes back", async () => {
    await open();
    const button = screen.getByTestId("victory-card-button");
    expect(document.body.style.overflow).toBe("hidden");
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: /close/i })).toHaveFocus();
    await act(async () => void fireEvent.keyDown(document, { key: "Escape" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    await act(async () => fireEvent.click(button));
    await act(async () => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /close/i })));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    button.focus();
    await act(async () => fireEvent.click(button));
    await act(async () => fireEvent.click(screen.getByTestId("victory-backdrop")));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus(); // back where it was
  });
  it("COPY LINK copies the result address and says COPIED", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await open();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /copy link/i })));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/games/g1abcdef-1234/victory`);
    expect(screen.getByRole("button", { name: /copied/i })).toBeInTheDocument();
    expect(screen.getByText("> COPIED")).toBeInTheDocument();
  });
  it("a refused clipboard says so instead of throwing", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async () => Promise.reject(new Error("no")) } });
    await open();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /copy link/i })));
    expect(screen.getByText(/COULD NOT COPY/)).toBeInTheDocument();
  });
});

describe("what is on the card", () => {
  it("shows the alias, never the real name, with the stats, game id and date as real text", async () => {
    const { g } = await open();
    const alias = ownerAliases(g.id, g.players.map((p) => p.id))[HUMAN];
    const card = screen.getByTestId("victory-card");
    expect(within(card).getByTestId("victory-alias")).toHaveTextContent(alias);
    expect(card.textContent).not.toContain("Ada");
    for (const text of ["GEODOMINION / VICTORY", "All ten nations conquered", "Rounds", "Attacks won / lost", "Dice luck", "G1ABCDEF"]) expect(card.textContent).toContain(text);
    expect(card.textContent).toMatch(/\b20\d\d\b/); // the date
  });
  it("the QR is an inline SVG whose payload is this game's result address (public, so no stats text is needed) and never the real name", async () => {
    await open();
    const svg = screen.getByRole("img", { name: "QR code: link to this match's stats" });
    expect(svg.tagName.toLowerCase()).toBe("svg");
    const payload = svg.getAttribute("data-payload")!;
    expect(payload).toBe(`${window.location.origin}/games/g1abcdef-1234/victory`);
    expect(payload).toContain("g1abcdef-1234");
    expect(payload).not.toContain("Ada");
    expect(payload).not.toContain("@");
  });
  it("the QR has a quiet zone of at least 4 modules, is square, and is about 150px on desktop", () => {
    const m = qrMatrix("https://example.com/games/abc/victory");
    const { d, size } = qrPath(m);
    expect(size).toBe(m.length + 2 * QUIET_ZONE);
    expect(QUIET_ZONE).toBeGreaterThanOrEqual(4);
    const coords = [...d.matchAll(/M(\d+) (\d+)h(\d+)/g)].map((x) => [Number(x[1]), Number(x[2]), Number(x[3])]);
    expect(Math.min(...coords.map((c) => c[0]))).toBeGreaterThanOrEqual(QUIET_ZONE);
    expect(Math.min(...coords.map((c) => c[1]))).toBeGreaterThanOrEqual(QUIET_ZONE);
    expect(Math.max(...coords.map((c) => c[0] + c[2]))).toBeLessThanOrEqual(size - QUIET_ZONE);
    expect(m.length).toBeGreaterThan(21);
    expect(/--vc-qr:\s*150px/.test(css)).toBe(true);
  });
  it("the QR is encoded with error correction M or higher", () => {
    const src = readFileSync("src/lib/victoryCard.ts", "utf8");
    expect(src).toMatch(/qrcode\(0, "(M|Q|H)"\)/);
  });
  it("when WebGL is not available the card is a plain CSS card (data-fallback) and every word is still there", async () => {
    await open(); // jsdom has no WebGL2
    const root = document.querySelector(".reflective-card")!;
    expect(root).toHaveAttribute("data-fallback");
    expect(screen.getByTestId("victory-alias")).toBeInTheDocument();
    expect(readFileSync("src/components/vendor/ReflectiveCard.css", "utf8")).toMatch(/\[data-fallback\] \.reflective-card__canvas\s*\{\s*display: none/);
  });
});

describe("the vendored component", () => {
  const code = readFileSync("src/components/vendor/ReflectiveCard.tsx", "utf8");
  const live = code.replace(/\/\/.*$/gm, "");
  it("references no camera or video API, no icon package, and never calls loseContext()", () => {
    for (const bad of ["getUserMedia", "mediaDevices", "srcObject", "videoSrc", "<video", "hugeicons", "loseContext"]) expect(live, bad).not.toContain(bad);
    expect(readFileSync("src/components/victory/VictoryCard.tsx", "utf8")).not.toMatch(/getUserMedia|mediaDevices/);
  });
  it("has onFailure, logs shader errors in development only, pauses off screen and in a hidden tab, and keeps dispose", () => {
    expect(live).toContain("onFailure");
    expect(live).toMatch(/if \(DEV\) console\.error/);
    expect(live).not.toMatch(/^\s*console\.error/m);
    expect(live).toContain("IntersectionObserver");
    expect(live).toContain("visibilitychange");
    expect(live).toContain("prefers-reduced-motion");
    expect(live).toContain("renderer?.dispose()");
  });
  it("the vendor README credits React Bits and lists the edits", () => {
    const readme = readFileSync("src/components/vendor/README.md", "utf8");
    expect(readme).toContain("ReflectiveCard");
    for (const word of ["inline SVG", "webcam", "onFailure", "loseContext", "development"]) expect(readme).toContain(word);
  });
});

describe("the card's colours", () => {
  const owners = [...globals.matchAll(/--(owner-\d+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()] as const);
  const blend = (fg: string, alpha: number, bg: string) => {
    const f = [1, 3, 5].map((i) => parseInt(fg.slice(i, i + 2), 16));
    const b = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
    return `#${f.map((v, i) => Math.round(v * alpha + b[i] * (1 - alpha)).toString(16).padStart(2, "0")).join("")}`;
  };
  it("text is 4.5:1 or better on the dark backing even over the brightest possible plate (pure white)", () => {
    const backing = /--vc-backing:\s*rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(css)!;
    expect(Number(backing[4])).toBeGreaterThanOrEqual(0.88);
    const hex = `#${[backing[1], backing[2], backing[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
    const worst = blend(hex, Number(backing[4]), "#ffffff");
    for (const name of ["ink", "muted", "accent"]) expect(contrast(cssVar(name), worst), name).toBeGreaterThanOrEqual(4.5);
  });
  it("the QR is dark on light with a strong contrast", () => {
    expect(contrast(cssVar("qr-dark"), cssVar("qr-light"))).toBeGreaterThan(15);
  });
  it("every card colour is 10 or more (OKLab x100) from every owner colour", () => {
    expect(owners).toHaveLength(10);
    const colours: Record<string, string> = { ink: cssVar("ink"), muted: cssVar("muted"), accent: cssVar("accent"), "qr-light": cssVar("qr-light"), "qr-dark": cssVar("qr-dark"), tint: CARD_TINT };
    for (const [name, hex] of Object.entries(colours)) for (const [owner, o] of owners) expect(colourDistance(hex, o), `${name} ${hex} vs ${owner} ${o}`).toBeGreaterThanOrEqual(10);
  });
  it("the plate itself is the vendor's dark theme with the warm light-grey tint, glare 0.4, tilt 10, no intro", () => {
    const src = readFileSync("src/components/victory/VictoryCard.tsx", "utf8");
    expect(src).toMatch(/theme="dark"/);
    expect(src).toMatch(/glare=\{0\.4\}/);
    expect(src).toMatch(/tiltStrength=\{10\}/);
    expect(src).toMatch(/intro=\{false\}/);
    expect(src).toContain("tint={CARD_TINT}");
    expect(resultUrl("https://x.test", "a b")).toBe("https://x.test/games/a%20b/victory");
  });
});
