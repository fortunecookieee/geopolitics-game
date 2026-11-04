// @vitest-environment jsdom
import "./helpers/dom";
import { renderToString } from "react-dom/server";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOOT_FADE_AT_MS, BOOT_TOTAL_MS, BootScreen, FADE_MS, resetBootForTests } from "@/components/landing/BootScreen";
import { setAudioFactoryForTests, writeSoundPref } from "@/lib/sound";
import { fakeAudio, setUserActivation } from "./helpers/fakeAudio";

let reduced = false;
let audio: ReturnType<typeof fakeAudio>;
let errors: ReturnType<typeof vi.spyOn>;
let warnings: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  window.sessionStorage.clear();
  window.localStorage.clear();
  resetBootForTests();
  audio = fakeAudio();
  setAudioFactoryForTests(audio.factory);
  setUserActivation(false);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  document.body.innerHTML = "";
  errors = vi.spyOn(console, "error");
  warnings = vi.spyOn(console, "warn");
});
afterEach(() => {
  expect(errors).not.toHaveBeenCalled();
  expect(warnings).not.toHaveBeenCalled();
  setAudioFactoryForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("the boot screen", () => {
  it("is not in the server HTML, so search engines and a slow page are never blocked", () => {
    expect(renderToString(<BootScreen />)).toBe("");
  });

  it("opens after load as a modal dialog with a screen-reader title, focus on Skip", () => {
    render(<BootScreen />);
    const dialog = screen.getByRole("dialog", { name: /GeoDominion is starting/i });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: /skip/i })).toHaveFocus();
  });

  it("fades out into the landing page by itself, with no click, in under 3 seconds", () => {
    expect(BOOT_TOTAL_MS).toBeLessThan(3000);
    render(<BootScreen />);
    advance(BOOT_FADE_AT_MS);
    expect(screen.getByTestId("boot-screen")).toHaveAttribute("data-leaving");
    advance(FADE_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Skip ends it at once", () => {
    render(<BootScreen />);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(screen.getByTestId("boot-screen")).toHaveAttribute("data-leaving");
    advance(FADE_MS);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Esc ends it at once", () => {
    render(<BootScreen />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByTestId("boot-screen")).toHaveAttribute("data-leaving");
  });

  it("a click or tap on the screen no longer ends it; it only unlocks the sound", () => {
    render(<BootScreen />);
    fireEvent.pointerDown(screen.getByTestId("boot-screen"));
    fireEvent.click(screen.getByTestId("boot-screen"));
    expect(screen.getByTestId("boot-screen")).not.toHaveAttribute("data-leaving");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("makes no sound before the attempt, and on a cold visit (no interaction yet) stays silent without creating audio", () => {
    render(<BootScreen />);
    advance(BOOT_TOTAL_MS);
    expect(audio.log.contexts).toBe(0);
  });

  it("when audio is allowed and ON: the jingle plays on load, and the entry tone when it ends", () => {
    setUserActivation(true);
    render(<BootScreen />);
    const jingle = audio.log.oscillators;
    expect(jingle).toBe(4 + 3 + 10); // arpeggio, a blip per line, a chirp per bar segment
    advance(BOOT_FADE_AT_MS);
    expect(audio.log.oscillators).toBe(jingle + 1); // plus the entry tone
    expect(audio.log.lastStop).toBeLessThan(4);
  });

  it("when the browser blocks audio it stays silent, then the first press unlocks it and plays the jingle from where the boot is", () => {
    render(<BootScreen />);
    advance(1200);
    expect(audio.log.contexts).toBe(0);
    setUserActivation(true);
    fireEvent.pointerUp(document.body);
    // gone by 1.2 s: the arpeggio, two blips and the first three chirps; left: 7 chirps and the last blip
    expect(audio.log.oscillators).toBe(8);
    fireEvent.pointerUp(document.body);
    fireEvent.keyDown(document.body, { key: "a" });
    expect(audio.log.oscillators).toBe(8); // once only
  });

  it("a key press unlocks it too", () => {
    render(<BootScreen />);
    setUserActivation(true);
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(audio.log.oscillators).toBe(17);
  });

  it("nothing plays after the boot ends: a press afterwards is silent, and Skip cuts what is left of the jingle", () => {
    setUserActivation(true);
    render(<BootScreen />);
    const before = audio.log.stopCalls.length;
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(audio.log.stopCalls.length).toBe(before + 17 + 1); // every jingle note is cut, plus the entry tone's own end
    const notes = audio.log.oscillators;
    advance(BOOT_TOTAL_MS * 2);
    fireEvent.pointerUp(document.body);
    fireEvent.keyDown(document.body, { key: "a" });
    expect(audio.log.oscillators).toBe(notes);
  });

  it("a silent boot that ends never plays late sounds on a later press", () => {
    render(<BootScreen />);
    advance(BOOT_TOTAL_MS);
    setUserActivation(true);
    fireEvent.pointerUp(document.body);
    fireEvent.keyDown(document.body, { key: "a" });
    advance(5000);
    expect(audio.log.contexts).toBe(0);
  });

  it("is silent when the toggle is OFF: it never attempts sound", () => {
    writeSoundPref("off");
    setUserActivation(true);
    render(<BootScreen />);
    fireEvent.pointerUp(document.body);
    fireEvent.keyDown(document.body, { key: "a" });
    advance(BOOT_TOTAL_MS);
    expect(audio.log.contexts).toBe(0); // the audio engine is never created or touched
  });

  it("never throws or logs when audio is blocked", () => {
    setUserActivation(true);
    setAudioFactoryForTests(() => {
      throw new Error("NotAllowedError");
    });
    render(<BootScreen />);
    expect(() => fireEvent.click(screen.getByRole("button", { name: /skip/i }))).not.toThrow();
  });

  it("is shown once per session", () => {
    const first = render(<BootScreen />);
    expect(window.sessionStorage.getItem("geodominion:boot-seen")).toBe("1");
    advance(BOOT_TOTAL_MS);
    first.unmount();
    render(<BootScreen />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("still shows only once per page load when sessionStorage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const first = render(<BootScreen />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    first.unmount();
    render(<BootScreen />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reduced motion skips it entirely; the entry tone still follows the toggle", () => {
    reduced = true;
    setUserActivation(true);
    render(<BootScreen />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(audio.log.oscillators).toBe(1);
  });

  it("reduced motion with the toggle OFF: no screen and no sound", () => {
    reduced = true;
    setUserActivation(true);
    writeSoundPref("off");
    render(<BootScreen />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(audio.log.contexts).toBe(0);
  });

  it("never edits the page behind it (no inert, no overflow), so nothing can be left locked", () => {
    const header = document.createElement("header");
    const main = document.createElement("main");
    document.body.append(header, main);
    render(<BootScreen />);
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    for (const el of [header, main, document.body]) expect(el).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
    advance(BOOT_FADE_AT_MS);
    advance(FADE_MS);
    for (const el of [header, main, document.body]) expect(el).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
  });

  it("does nothing on any route but the landing page", () => {
    window.history.pushState({}, "", "/games/abc");
    try {
      const header = document.createElement("header");
      document.body.append(header);
      render(<BootScreen />);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.documentElement).not.toHaveAttribute("data-boot");
      expect(header).not.toHaveAttribute("inert");
      expect(document.body.style.overflow).toBe("");
    } finally {
      window.history.pushState({}, "", "/");
    }
  });

});
