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

  it("a click or tap anywhere ends it at once", () => {
    render(<BootScreen />);
    fireEvent.pointerDown(screen.getByTestId("boot-screen"));
    expect(screen.getByTestId("boot-screen")).toHaveAttribute("data-leaving");
  });

  it("makes no sound before the attempt, and on a cold visit (no interaction yet) stays silent without creating audio", () => {
    render(<BootScreen />);
    advance(BOOT_TOTAL_MS);
    expect(audio.log.contexts).toBe(0);
  });

  it("does not play late sounds on a later click after a silent boot", () => {
    render(<BootScreen />);
    advance(BOOT_TOTAL_MS);
    setUserActivation(true);
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    advance(5000);
    expect(audio.log.contexts).toBe(0);
  });

  it("when audio is allowed and ON: beeps while typing and the entry tone when it ends", () => {
    setUserActivation(true);
    render(<BootScreen />);
    expect(audio.log.oscillators).toBe(3); // three beeps, scheduled with the lines
    advance(BOOT_FADE_AT_MS);
    expect(audio.log.oscillators).toBe(4); // plus the entry tone
  });

  it("ending it with a click (an interaction) lets the entry tone play then", () => {
    render(<BootScreen />);
    setUserActivation(true);
    fireEvent.pointerDown(screen.getByTestId("boot-screen"));
    expect(audio.log.oscillators).toBe(1);
  });

  it("is silent when the toggle is OFF: it never attempts sound", () => {
    writeSoundPref("off");
    setUserActivation(true);
    render(<BootScreen />);
    advance(BOOT_TOTAL_MS);
    expect(audio.log.contexts).toBe(0);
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

  it("puts the page behind out of reach while open (inert, no scrolling), and restores it", () => {
    const header = document.createElement("header");
    const main = document.createElement("main");
    document.body.append(header, main);
    render(<BootScreen />);
    expect(header).toHaveAttribute("inert");
    expect(main).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");
    advance(BOOT_FADE_AT_MS);
    advance(FADE_MS);
    expect(header).not.toHaveAttribute("inert");
    expect(main).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).not.toBe("hidden");
  });
});
