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
  armSoundUnlock,
  playBootJingle,
  type BootTimeline,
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

const TIMELINE: BootTimeline = { lines: [0.1, 0.95, 1.75], barStart: 1.0, barSegments: 10, barStep: 0.07 };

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
    expect(playBootJingle(TIMELINE)).toBeNull();
    expect(playEntryTone()).toBe(false);
    expect(log.contexts).toBe(0);
  });

  it("is silent when the toggle is OFF, even when audio would be allowed: it never attempts", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    writeSoundPref("off");
    expect(playEntryTone()).toBe(false);
    expect(playBootJingle(TIMELINE)).toBeNull();
    expect(playBlip()).toBe(false);
    expect(log.contexts).toBe(0);
  });

  it("plays when allowed and ON: a single rising entry tone (no loop) and short beeps, quietly", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    expect(playBootJingle(TIMELINE)).not.toBeNull();
    const jingleNotes = log.oscillators;
    expect(playEntryTone()).toBe(true);
    expect(log.oscillators).toBe(jingleNotes + 1);
    expect(log.resumed).toBeGreaterThan(0);
    expect(log.lastStop).toBeLessThan(3.2);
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
    expect(screen.getByRole("button", { name: /sound: on/i })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /sound: on/i }));
    expect(window.localStorage.getItem(SOUND_KEY)).toBe("off");
    expect(log.oscillators).toBe(0); // turning off is silent

    setUserActivation(true); // the click is an interaction
    await user.click(screen.getByRole("button", { name: /sound: off/i }));
    expect(window.localStorage.getItem(SOUND_KEY)).toBe("on");
    expect(log.oscillators).toBe(1);
    expect(log.resumed).toBe(1);
  });

  it("follows a change made elsewhere", () => {
    render(<SoundToggle />);
    act(() => writeSoundPref("off"));
    expect(screen.getByRole("button", { name: /sound: off/i })).toBeInTheDocument();
  });
});

describe("the 8-bit boot jingle", () => {
  it("is one named function: 4 arpeggio notes + a blip per line + a chirp per bar segment, within about 2.5 seconds, never looping", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    const handle = playBootJingle(TIMELINE);
    expect(handle).not.toBeNull();
    expect(log.oscillators).toBe(4 + 3 + 10);
    expect(log.lastStop).toBeLessThanOrEqual(2.5);
    expect(Math.max(...log.starts)).toBeLessThan(2);
    expect(log.contexts).toBe(1);
  });

  it("is silent and creates nothing when the toggle is OFF", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    writeSoundPref("off");
    expect(playBootJingle(TIMELINE)).toBeNull();
    expect(log.contexts).toBe(0);
  });

  it("is silent and creates nothing before the browser allows audio", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    expect(playBootJingle(TIMELINE)).toBeNull();
    expect(log.contexts).toBe(0);
  });

  it("does not throw or log when the AudioContext is blocked or missing", () => {
    setUserActivation(true);
    setAudioFactoryForTests(() => {
      throw new Error("NotAllowedError");
    });
    expect(() => playBootJingle(TIMELINE)).not.toThrow();
    expect(playBootJingle(TIMELINE)).toBeNull();
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    setAudioFactoryForTests(null);
    expect(() => playBootJingle(TIMELINE)).not.toThrow();
    vi.unstubAllGlobals();
  });

  it("keeps the gain under the cap: master at most 0.15 and every note at most 1 of it", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    playBootJingle(TIMELINE);
    expect(log.masterGain.length).toBeGreaterThan(0);
    for (const v of log.masterGain) expect(v).toBeLessThanOrEqual(0.15);
    expect(Math.max(...log.peaks)).toBeLessThanOrEqual(1);
    expect(Math.max(...log.masterGain) * Math.max(...log.peaks)).toBeLessThanOrEqual(0.15);
  });

  it("started late, it plays only what is still to come, shifted to start now", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    playBootJingle(TIMELINE, 1.2);
    // gone: the arpeggio, the first two blips and the first 3 chirps (at 1.0, 1.07, 1.14); left: 7 chirps + the last blip
    expect(log.oscillators).toBe(7 + 1);
    expect(Math.min(...log.starts)).toBeCloseTo(0.01, 1);
    expect(log.lastStop).toBeLessThan(1.3);
  });

  it("can be cut short, and cutting stops every note", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    setUserActivation(true);
    const handle = playBootJingle(TIMELINE)!;
    const before = log.stopCalls.length;
    handle.stop();
    expect(log.stopCalls.length).toBe(before + log.oscillators);
    expect(() => handle.stop()).not.toThrow();
  });
});

describe("the one-time unlock", () => {
  afterEach(() => {
    setUserActivation(false);
  });

  it("fires once on the first press after the browser allows audio, then is gone", () => {
    const onUnlock = vi.fn();
    armSoundUnlock(onUnlock);
    document.dispatchEvent(new Event("pointerdown"));
    expect(onUnlock).not.toHaveBeenCalled(); // not yet an interaction in the browser's eyes: stays armed
    setUserActivation(true);
    document.dispatchEvent(new Event("pointerup"));
    document.dispatchEvent(new Event("pointerdown"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it("works for a key press, and ignores Esc (that ends the boot screen)", () => {
    const onUnlock = vi.fn();
    armSoundUnlock(onUnlock);
    setUserActivation(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(onUnlock).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it("can be disarmed, twice safely, and then never fires", () => {
    const onUnlock = vi.fn();
    const disarm = armSoundUnlock(onUnlock);
    disarm();
    expect(() => disarm()).not.toThrow();
    setUserActivation(true);
    document.dispatchEvent(new Event("pointerup"));
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it("touches no audio engine while waiting", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    armSoundUnlock(() => {});
    document.dispatchEvent(new Event("pointerdown"));
    expect(log.contexts).toBe(0);
  });
});
