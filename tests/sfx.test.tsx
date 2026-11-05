// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClickSounds } from "@/components/ClickSounds";
import { Button } from "@/components/ui/button";
import { GAME_WIN_MAX_SECONDS, MAX_SOUNDS_PER_SECOND, SFX, playEventSound, playSfx, resetSfxForTests, type SfxName } from "@/lib/sfx";
import { MAX_GAIN, setAudioFactoryForTests, writeSoundPref } from "@/lib/sound";
import { fakeAudio, setUserActivation } from "./helpers/fakeAudio";

// Task 8.12: the game sounds. The audio engine is a recording fake; time is a number the test moves.

let audio: ReturnType<typeof fakeAudio>;
let now = 0;
let errors: ReturnType<typeof vi.spyOn>;
let warnings: ReturnType<typeof vi.spyOn>;
const NAMES: SfxName[] = ["yourTurn", "attackStart", "diceRoll", "dieWin", "dieLoss", "conquest", "conquered", "gameWin", "gameLoss", "click", "rivalTick"];
const notes = () => audio.log.oscillators + audio.log.noise;

beforeEach(() => {
  window.localStorage.clear();
  audio = fakeAudio();
  setAudioFactoryForTests(audio.factory);
  setUserActivation(true);
  now = 1_000_000;
  resetSfxForTests(() => now);
  errors = vi.spyOn(console, "error");
  warnings = vi.spyOn(console, "warn");
});
afterEach(() => {
  expect(errors).not.toHaveBeenCalled();
  expect(warnings).not.toHaveBeenCalled();
  setAudioFactoryForTests(null);
  setUserActivation(false);
  resetSfxForTests();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ev = (type: string, actorId: string | null, payload: Record<string, unknown> = {}) => ({ type, actorId, payload });
const ME = { humanId: "p3", speed: 1 as const };

describe("the sound definitions", () => {
  it("every event name maps to a sound, and the map has nothing else", () => {
    expect(Object.keys(SFX).sort()).toEqual([...NAMES].sort());
    for (const name of NAMES) expect(SFX[name].length, name).toBeGreaterThan(0);
  });
  it("each sound is short, never loops, and is at most as loud as the master gain", () => {
    for (const name of NAMES) {
      const end = Math.max(...SFX[name].map((t) => t.at + t.dur));
      expect(end, name).toBeLessThanOrEqual(name === "gameWin" ? GAME_WIN_MAX_SECONDS : 1.1);
      for (const t of SFX[name]) {
        expect(t.vol ?? 1, name).toBeLessThanOrEqual(1);
        expect(t.dur, name).toBeLessThan(name === "gameWin" ? 1.2 : 1);
      }
    }
  });
  it("plays each one when allowed, with the master gain under the cap", () => {
    for (const name of NAMES) {
      now += 5000;
      expect(playSfx(name), name).toBe(true);
    }
    expect(notes()).toBeGreaterThan(NAMES.length);
    for (const v of audio.log.masterGain) expect(v).toBeLessThanOrEqual(MAX_GAIN);
    expect(Math.max(...audio.log.peaks) * Math.max(...audio.log.masterGain)).toBeLessThanOrEqual(0.15);
    expect(MAX_GAIN).toBe(0.15);
  });
  it("the dice rattle is noise bursts, and a loss ticks lower than a win", () => {
    expect(SFX.diceRoll.every((t) => t.noise)).toBe(true);
    expect(SFX.dieLoss[0].freq).toBeLessThan(SFX.dieWin[0].freq);
    playSfx("diceRoll");
    expect(audio.log.noise).toBe(SFX.diceRoll.length);
    expect(audio.log.oscillators).toBe(0);
  });
  it("falls back to short ticks where noise buffers do not exist", () => {
    const base = audio.factory;
    setAudioFactoryForTests(() => {
      const ctx = base();
      delete (ctx as { createBuffer?: unknown }).createBuffer;
      return ctx;
    });
    expect(playSfx("diceRoll")).toBe(true);
    expect(audio.log.oscillators).toBe(SFX.diceRoll.length);
  });
});

describe("the rules", () => {
  it("nothing plays, and no audio engine is created, when the toggle is OFF", () => {
    writeSoundPref("off");
    for (const name of NAMES) expect(playSfx(name)).toBe(false);
    expect(playEventSound(ev("game_over", "p3", { status: "won" }), ME)).toBe(false);
    expect(audio.log.contexts).toBe(0);
  });
  it("nothing plays before the visitor has interacted with the page", () => {
    setUserActivation(false);
    expect(playSfx("yourTurn")).toBe(false);
    expect(audio.log.contexts).toBe(0);
  });
  it("the saved choice persists: turning it OFF and ON again is respected", () => {
    writeSoundPref("off");
    expect(playSfx("click")).toBe(false);
    writeSoundPref("on");
    expect(playSfx("click")).toBe(true);
    expect(window.localStorage.getItem("geodominion:sound")).toBe("on");
  });
  it("does not throw or log when the AudioContext is blocked, broken or missing", () => {
    setAudioFactoryForTests(() => {
      throw new Error("NotAllowedError");
    });
    for (const name of NAMES) expect(() => playSfx(name)).not.toThrow();
    expect(playSfx("click")).toBe(false);
    setAudioFactoryForTests(() => ({
      currentTime: 0,
      destination: {},
      createGain: () => {
        throw new Error("broken");
      },
      createOscillator: () => {
        throw new Error("broken");
      },
    }));
    expect(() => playEventSound(ev("conquest", "p3"), ME)).not.toThrow();
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    setAudioFactoryForTests(null);
    expect(() => playSfx("yourTurn")).not.toThrow();
  });
  it("reduced motion changes nothing about sound", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    expect(playSfx("yourTurn")).toBe(true);
  });
});

describe("the rate limit", () => {
  it(`never more than ${MAX_SOUNDS_PER_SECOND} sounds in one second, and room again a second later`, () => {
    const results = Array.from({ length: 10 }, () => playSfx("click"));
    expect(results.filter(Boolean)).toHaveLength(MAX_SOUNDS_PER_SECOND);
    now += 999;
    expect(playSfx("click")).toBe(false);
    now += 2;
    expect(playSfx("click")).toBe(true);
  });
  it("holds across different sounds and across a whole composite roll counted once", () => {
    expect(playEventSound(ev("battle_round", "p3", { defenderOwnerId: "p4", pairings: [{ winner: "attacker" }, { winner: "defender" }] }), ME)).toBe(true);
    expect(playSfx("click")).toBe(true);
    expect(playSfx("conquest")).toBe(true);
    expect(playSfx("yourTurn")).toBe(true);
    expect(playSfx("gameWin")).toBe(false);
  });
  it("rivals' ticks leave room: at most two ticks a second", () => {
    const ticks = Array.from({ length: 6 }, () => playEventSound(ev("turn_started", "p5", { playerId: "p5" }), ME));
    expect(ticks.filter(Boolean)).toHaveLength(2);
    expect(playSfx("click")).toBe(true);
    expect(playSfx("click")).toBe(true);
  });
});

describe("the victory fanfare", () => {
  it("is a rising arpeggio ending on a held major chord, about 1.5 to 2 seconds, as quiet as the other effects", () => {
    const tones = SFX.gameWin;
    const end = Math.max(...tones.map((t) => t.at + t.dur));
    expect(end).toBeGreaterThanOrEqual(1.5);
    expect(end).toBeLessThanOrEqual(2);
    const arpeggio = tones.filter((t) => t.dur < 0.5);
    expect(arpeggio.map((t) => t.freq)).toEqual([...arpeggio.map((t) => t.freq)].sort((a, b) => a - b)); // rising
    const chord = tones.filter((t) => t.dur >= 0.5);
    expect(chord.map((t) => t.freq)).toEqual([523.25, 659.25, 783.99, 1046.5]); // C E G C: C major
    expect(new Set(chord.map((t) => t.at)).size).toBe(1); // struck together
    const loudest = Math.max(...SFX.conquest.map((t) => t.vol ?? 1));
    expect(chord.reduce((sum, t) => sum + (t.vol ?? 1), 0)).toBeLessThanOrEqual(loudest * 2.2); // the chord's sum stays near the other effects
    for (const t of tones) expect(t.vol ?? 1).toBeLessThanOrEqual(0.7);
  });
  it("plays once on the won transition, and is silent when sound is off or for a lost game or a spectator", () => {
    now += 5000;
    const won = ev("game_over", null, { status: "won" });
    const before = notes();
    expect(playEventSound(won, ME)).toBe(true);
    expect(notes() - before).toBe(SFX.gameWin.length); // once, not twice
    now += 5000;
    const spec = notes();
    playEventSound(ev("game_over", null, { status: "won" }), { humanId: null, speed: 1 });
    expect(notes() - spec).toBeLessThan(SFX.gameWin.length); // a spectator never hears the fanfare
    writeSoundPref("off");
    now += 5000;
    const off = notes();
    expect(playEventSound(won, ME)).toBe(false);
    expect(notes()).toBe(off);
  });
  it("is not played when a finished game is loaded: only a live game_over event asks for it", () => {
    const board = readFileSync("src/components/board/useBoard.ts", "utf8");
    const load = board.slice(board.indexOf("const loadAll"), board.indexOf("// ----", board.indexOf("const loadAll")));
    expect(load).not.toMatch(/playEventSound|playSfx/);
  });
});

describe("from a game event to a sound", () => {
  it("your turn, your attack, your conquest and the ending have their own sounds", () => {
    const heard = (e: ReturnType<typeof ev>) => {
      now += 5000;
      const before = notes();
      const played = playEventSound(e, ME);
      return { played, added: notes() - before };
    };
    expect(heard(ev("turn_started", "p3", { playerId: "p3" }))).toEqual({ played: true, added: SFX.yourTurn.length });
    expect(heard(ev("attack_started", "p3"))).toEqual({ played: true, added: SFX.attackStart.length });
    expect(heard(ev("conquest", "p3", { defenderCode: "BR" }))).toEqual({ played: true, added: SFX.conquest.length });
    expect(heard(ev("game_over", null, { status: "won" })).added).toBe(SFX.gameWin.length);
    expect(heard(ev("game_over", null, { status: "lost" })).added).toBe(SFX.gameLoss.length);
  });
  it("a roll is the rattle plus one tick per pair, high for a win and low for a loss, from my side", () => {
    playEventSound(ev("battle_round", "p3", { defenderOwnerId: "p4", pairings: [{ winner: "attacker" }, { winner: "defender" }, { winner: "tie" }] }), ME);
    expect(audio.log.noise).toBe(SFX.diceRoll.length);
    expect(audio.log.oscillators).toBe(3);
    audio.log.oscillators = 0;
    now += 5000;
    playEventSound(ev("battle_round", "p5", { defenderOwnerId: "p3", pairings: [{ winner: "defender" }] }), ME); // I am the defender and I won
    expect(audio.log.oscillators).toBe(1);
  });
  it("being conquered has its own sound, after the roll against me", () => {
    playEventSound(ev("battle_round", "p5", { defenderOwnerId: "p3", pairings: [{ winner: "attacker" }] }), ME);
    now += 5000;
    const before = notes();
    expect(playEventSound(ev("conquest", "p5", { defenderCode: "ZA" }), ME)).toBe(true);
    expect(notes() - before).toBe(SFX.conquered.length);
  });
  it("rivals' events: a tick each at 1X, every second one at 2X, none at 4X", () => {
    const run = (speed: 1 | 2 | 4) => {
      resetSfxForTests(() => now);
      let played = 0;
      for (let i = 0; i < 8; i++) {
        now += 1000;
        if (playEventSound(ev("npc_decision", "p5"), { humanId: "p3", speed })) played++;
      }
      return played;
    };
    expect(run(1)).toBe(8);
    expect(run(2)).toBe(4);
    expect(run(4)).toBe(0);
  });
  it("your own placing is silent, and a spectator hears only the quiet ticks", () => {
    expect(playEventSound(ev("reinforcements_placed", "p3"), ME)).toBe(false);
    now += 5000;
    expect(playEventSound(ev("conquest", "p3"), { humanId: null, speed: 1 })).toBe(true);
    expect(notes()).toBe(SFX.rivalTick.length);
    now += 5000;
    expect(playEventSound(ev("game_over", null, { status: "won" }), { humanId: null, speed: 1 })).toBe(true); // a tick, not the fanfare
    expect(notes()).toBe(2);
  });
});

describe("the click on main buttons", () => {
  it("clicks on a Button, not on a disabled one or plain text, and never on the boot screen", () => {
    render(
      <>
        <ClickSounds />
        <Button>Go</Button>
        <Button disabled>Off</Button>
        <p>text</p>
        <div className="boot-overlay">
          <Button>Skip</Button>
        </div>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(notes()).toBe(SFX.click.length);
    now += 5000;
    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    fireEvent.click(screen.getByText("text"));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(notes()).toBe(SFX.click.length);
  });
  it("is silent when OFF", () => {
    writeSoundPref("off");
    render(
      <>
        <ClickSounds />
        <Button>Go</Button>
      </>,
    );
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Go" })));
    expect(audio.log.contexts).toBe(0);
  });
});
