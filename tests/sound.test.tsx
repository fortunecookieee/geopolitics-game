// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundToggle } from "@/components/SoundToggle";
import {
  MAX_GAIN,
  playBlip,
  playBootSequence,
  readSoundPref,
  setAudioFactoryForTests,
  SOUND_KEY,
  writeSoundPref,
  type AudioContextLike,
} from "@/lib/sound";

/** A recording stand-in for the Web Audio engine. */
function fakeAudio() {
  const log = { contexts: 0, oscillators: 0, resumed: 0, masterGain: [] as number[], peaks: [] as number[], lastStop: 0 };
  const param = (sink?: number[]) => ({
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: (v: number) => void sink?.push(v),
    exponentialRampToValueAtTime: () => {},
  });
  const factory = (): AudioContextLike => {
    log.contexts += 1;
    let gains = 0;
    return {
      currentTime: 0,
      destination: {},
      state: "suspended",
      resume: () => {
        log.resumed += 1;
        return Promise.resolve();
      },
      createGain: () => {
        gains += 1;
        const first = gains === 1;
        const gain = param(first ? undefined : log.peaks);
        if (first) Object.defineProperty(gain, "value", { get: () => 0, set: (v: number) => log.masterGain.push(v) });
        return { gain, connect: () => {} };
      },
      createOscillator: () => {
        log.oscillators += 1;
        return { type: "square", frequency: param(), connect: () => {}, start: () => {}, stop: (t: number) => void (log.lastStop = Math.max(log.lastStop, t)) };
      },
    };
  };
  return { log, factory };
}

beforeEach(() => {
  window.localStorage.clear();
  writeSoundPref("off");
  setAudioFactoryForTests(null);
});
afterEach(() => {
  setAudioFactoryForTests(null);
  vi.restoreAllMocks();
});

describe("sound preference (saved choice)", () => {
  it("is off until the visitor chooses, and is saved in localStorage", () => {
    window.localStorage.clear();
    expect(readSoundPref()).toBe("off");
    writeSoundPref("on");
    expect(window.localStorage.getItem(SOUND_KEY)).toBe("on");
    expect(readSoundPref()).toBe("on");
  });

  it("never throws when storage is blocked: it falls back to memory for this page", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => writeSoundPref("on")).not.toThrow();
    expect(readSoundPref()).toBe("on");
    expect(() => writeSoundPref("off")).not.toThrow();
    expect(readSoundPref()).toBe("off");
  });
});

describe("the synth", () => {
  it("plays nothing, and does not even create an audio context, when sound is off", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    expect(playBlip()).toBe(false);
    expect(log.contexts).toBe(0);
  });

  it("plays the boot sequence when asked (the click that chose sound), quietly and briefly", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    expect(playBootSequence()).toBe(true);
    expect(log.contexts).toBe(1);
    expect(log.oscillators).toBe(4);
    expect(log.resumed).toBe(1);
    expect(log.lastStop).toBeLessThan(1.1);
  });

  it("keeps the volume low: the master gain never exceeds 0.15 and each tone peaks at 1 of it", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    playBootSequence();
    expect(log.masterGain.length).toBeGreaterThan(0);
    for (const v of log.masterGain) expect(v).toBeLessThanOrEqual(MAX_GAIN);
    for (const v of log.peaks) expect(v).toBeLessThanOrEqual(1);
    expect(MAX_GAIN).toBeLessThanOrEqual(0.15);
  });

  it("a blip plays only when the saved choice is on", () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    writeSoundPref("on");
    expect(playBlip()).toBe(true);
    expect(log.oscillators).toBe(1);
  });

  it("never throws when audio is blocked or missing", () => {
    setAudioFactoryForTests(() => {
      throw new Error("NotAllowedError");
    });
    expect(() => playBootSequence()).not.toThrow();
    expect(playBootSequence()).toBe(false);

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
    expect(() => playBootSequence()).not.toThrow();
    writeSoundPref("on");
    expect(() => playBlip()).not.toThrow();
  });
});

describe("the header SOUND ON/OFF toggle", () => {
  it("shows the saved choice, flips it, and blips only when turning on", async () => {
    const { log, factory } = fakeAudio();
    setAudioFactoryForTests(factory);
    const user = userEvent.setup();
    render(<SoundToggle />);
    const button = screen.getByRole("button", { name: /sound is off/i });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(log.contexts).toBe(0); // nothing before a click

    await user.click(button);
    expect(readSoundPref()).toBe("on");
    expect(screen.getByRole("button", { name: /sound is on/i })).toHaveAttribute("aria-pressed", "true");
    expect(log.oscillators).toBe(1);

    await user.click(screen.getByRole("button", { name: /sound is on/i }));
    expect(readSoundPref()).toBe("off");
    expect(log.oscillators).toBe(1); // turning off is silent
  });

  it("follows a change made elsewhere (another tab)", () => {
    render(<SoundToggle />);
    act(() => writeSoundPref("on"));
    expect(screen.getByRole("button", { name: /sound is on/i })).toBeInTheDocument();
  });
});
