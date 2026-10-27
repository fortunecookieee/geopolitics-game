/**
 * Sound for the whole app (DESIGN.md 6 and 9.11), generated with the Web Audio API: no files, no packages.
 * Rules: sound only ever plays after the visitor has chosen it (a click is what allows audio, and the choice is saved);
 * the volume is low (the master gain never exceeds MAX_GAIN); and nothing here ever throws, because browsers may block
 * audio or storage. This is the base for task 8.12 (game sound effects).
 */
export const MAX_GAIN = 0.15;
const MASTER_GAIN = 0.12;
export const SOUND_KEY = "geodominion:sound";

export type SoundPref = "on" | "off";

// --- the saved choice (localStorage, never throws; a visitor who has not chosen is "off") ---
let listeners: Array<() => void> = [];
let memoryPref: SoundPref = "off";

export function readSoundPref(): SoundPref {
  try {
    const stored = window.localStorage.getItem(SOUND_KEY);
    if (stored === "on" || stored === "off") return stored;
  } catch {
    return memoryPref;
  }
  return memoryPref === "on" ? "on" : "off";
}

export function writeSoundPref(pref: SoundPref): void {
  memoryPref = pref;
  try {
    window.localStorage.setItem(SOUND_KEY, pref);
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
  listeners.forEach((l) => l());
}

export function subscribeSoundPref(onChange: () => void): () => void {
  listeners = [...listeners, onChange];
  const onStorage = (e: StorageEvent) => {
    if (e.key === SOUND_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners = listeners.filter((l) => l !== onChange);
    window.removeEventListener("storage", onStorage);
  };
}

// --- the synth ---
type ParamLike = { value: number; setValueAtTime(v: number, t: number): unknown; linearRampToValueAtTime(v: number, t: number): unknown; exponentialRampToValueAtTime(v: number, t: number): unknown };
type NodeLike = { connect(to: unknown): unknown };
type GainLike = NodeLike & { gain: ParamLike };
type OscLike = NodeLike & { type: string; frequency: ParamLike; start(t: number): void; stop(t: number): void };
export interface AudioContextLike {
  currentTime: number;
  destination: unknown;
  state?: string;
  resume?(): Promise<void> | void;
  createGain(): GainLike;
  createOscillator(): OscLike;
}
type Factory = () => AudioContextLike;

const realFactory: Factory = () => {
  const Ctor = (window as unknown as { AudioContext?: new () => AudioContextLike; webkitAudioContext?: new () => AudioContextLike }).AudioContext ??
    (window as unknown as { webkitAudioContext?: new () => AudioContextLike }).webkitAudioContext;
  if (!Ctor) throw new Error("No Web Audio");
  return new Ctor();
};

let factory: Factory = realFactory;
let context: AudioContextLike | null = null;
let master: GainLike | null = null;

/** Tests swap the audio engine for a fake one. */
export function setAudioFactoryForTests(f: Factory | null): void {
  factory = f ?? realFactory;
  context = null;
  master = null;
}

type Tone = { freq: number; to?: number; at: number; dur: number; type?: "square" | "sine" | "triangle" };

function play(tones: Tone[]): boolean {
  try {
    if (!context) {
      context = factory();
      master = context.createGain();
      master.gain.value = Math.min(MASTER_GAIN, MAX_GAIN);
      master.connect(context.destination);
    }
    const ctx = context;
    if (ctx.state === "suspended") void Promise.resolve(ctx.resume?.()).catch(() => {});
    const base = ctx.currentTime;
    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = tone.type ?? "square";
      const start = base + tone.at;
      const end = start + tone.dur;
      osc.frequency.setValueAtTime(tone.freq, start);
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, end);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(1, start + Math.min(0.01, tone.dur / 4));
      env.gain.linearRampToValueAtTime(0.0001, end);
      osc.connect(env);
      env.connect(master);
      osc.start(start);
      osc.stop(end + 0.02);
    }
    return true;
  } catch {
    context = null;
    master = null;
    return false;
  }
}

/** The boot beeps and a short rising tone (about 0.9 seconds). Call it from the click that chose sound. Never throws. */
export function playBootSequence(): boolean {
  return play([
    { freq: 660, at: 0, dur: 0.07 },
    { freq: 660, at: 0.11, dur: 0.07 },
    { freq: 990, at: 0.22, dur: 0.09 },
    { freq: 220, to: 880, at: 0.4, dur: 0.45, type: "sine" },
  ]);
}

/** A tiny confirmation blip, only if the saved choice is "on". Never throws. */
export function playBlip(): boolean {
  if (readSoundPref() !== "on") return false;
  return play([{ freq: 1200, at: 0, dur: 0.04 }]);
}
