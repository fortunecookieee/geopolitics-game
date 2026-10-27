// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundToggle } from "@/components/SoundToggle";
import {
  audioAllowed,
  MAX_GAIN,
  playBlip,
  playEntryTone,
  playTypingBeeps,
  readSoundPref,
  setAudioFactoryForTests,
  SOUND_KEY,
  writeSoundPref,
} from "@/lib/sound";
import { fakeAudio, setUserActivation } from "./helpers/fakeAudio";

let errors: ReturnType<typeof vi.spyOn>;
let warnings: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  window.localStorage.clear();
  setAudioFactoryForTests(null);
  setUserActivation(false);
  errors = vi.spyOn(console, "error");
  warnings = vi.spyOn(console, "warn");
});
afterEach(() => {
  expect(errors).not.toHaveBeenCalled();
  expect(warnings).not.toHaveBeenCalled();
  setAudioFactoryForTests(null);
  vi.restoreAllMocks();
});

describe("the saved choice", () => {
  it("is ON (meaning: if the browser allows) on a first visit, and the toggle's choice persists in localStorage", () => {
    expect(readSoundPref()).toBe("on");
    writeSoundPref("off");
    expect(window.localStorage.getItem(SOUND_KEY)).toBe("off");
    expect(readSoundPref()).toBe("off");
  });

  it("never throws when storage is blocked: it falls back to memory for this page", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => writeSoundPref("off")).not.toThrow();
    expect(readSoundPref()).toBe("off");
  });
});

describe("the synth", () => {
  it("creates no audio engine at all until the browser reports an interaction (so no console warning)", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    expect(audioAllowed()).toBe(false);
    expect(playTypingBeeps([0, 0.5])).toBe(false);
    expect(playEntryTone()).toBe(false);
    expect(log.contexts).toBe(0);
  });

  it("is silent when the toggle is OFF, even when audio would be allowed: it never attempts", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    writeSoundPref("off");
    expect(playEntryTone()).toBe(false);
    expect(playTypingBeeps([0])).toBe(false);
    expect(playBlip()).toBe(false);
    expect(log.contexts).toBe(0);
  });

  it("plays when allowed and ON: a single rising entry tone (no loop) and short beeps, quietly", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    expect(playTypingBeeps([0.1, 0.95, 1.75])).toBe(true);
    expect(playEntryTone()).toBe(true);
    expect(log.oscillators).toBe(4);
    expect(log.resumed).toBeGreaterThan(0);
    expect(log.lastStop).toBeLessThan(2);
    for (const v of log.masterGain) expect(v).toBeLessThanOrEqual(MAX_GAIN);
    for (const v of log.peaks) expect(v).toBeLessThanOrEqual(1);
    expect(MAX_GAIN).toBeLessThanOrEqual(0.15);
  });

  it("never throws or logs when audio is blocked or broken", () => {
    setUserActivation(true);
    setAudioFactoryForTests(() => {
      throw new Error("NotAllowedError");
    });
    expect(() => playEntryTone()).not.toThrow();
    expect(playEntryTone()).toBe(false);
    setAudioFactoryForTests(() => ({
      currentTime: 0,
      destination: {},
      state: "suspended",
      resume: () => Promise.reject(new Error("blocked")),
      createGain: () => ({ gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }),
      createOscillator: () => {
        throw new Error("no oscillator");
      },
    }));
    expect(() => playEntryTone()).not.toThrow();
    expect(() => playBlip()).not.toThrow();
  });
});

describe("the header SOUND ON/OFF toggle", () => {
  it("shows ON on a first visit, persists OFF, and turning it back on resumes audio with one short blip", async () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    const user = userEvent.setup();
    render(<SoundToggle />);
    expect(screen.getByRole("button", { name: /sound is on/i })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /sound is on/i }));
    expect(window.localStorage.getItem(SOUND_KEY)).toBe("off");
    expect(log.oscillators).toBe(0); // turning off is silent

    setUserActivation(true); // the click is an interaction
    await user.click(screen.getByRole("button", { name: /sound is off/i }));
    expect(window.localStorage.getItem(SOUND_KEY)).toBe("on");
    expect(log.oscillators).toBe(1);
    expect(log.resumed).toBe(1);
  });

  it("follows a change made elsewhere", () => {
    render(<SoundToggle />);
    act(() => writeSoundPref("off"));
    expect(screen.getByRole("button", { name: /sound is off/i })).toBeInTheDocument();
  });
});
