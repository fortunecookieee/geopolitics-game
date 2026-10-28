/**
 * Sound for the whole app (DESIGN.md 6 and 9.11), generated with the Web Audio API: no files, no packages.
 * Rules: a short entry tone is attempted once per session and never loops; the header toggle controls everything (OFF
 * means sound is never even attempted); the volume is low (the master gain never exceeds MAX_GAIN); and nothing here
 * ever throws or logs. Browsers block audio until the visitor has interacted with the page, and some print a console
 * warning if an AudioContext is merely created before that, so no context is created until the browser reports an
 * interaction (`audioAllowed`). Nothing is ever queued for later. This is the base for task 8.12 (game sound effects).
 */
export const MAX_GAIN = 0.15;
const MASTER_GAIN = 0.12;
export const SOUND_KEY = "geodominion:sound";

export type SoundPref = "on" | "off";

// --- the saved choice (localStorage, never throws; a visitor who has not chosen is "on", meaning "if allowed") ---
let listeners: Array<() => void> = [];
let memoryPref: SoundPref | null = null;

export function readSoundPref(): SoundPref {
  try {
    const stored = window.localStorage.getItem(SOUND_KEY);
    return stored === "off" ? "off" : "on"; // nothing saved yet means ON-if-allowed
  } catch {
    return memoryPref ?? "on"; // storage blocked: the choice made on this page, if any
  }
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
type BufferSourceLike = NodeLike & { buffer: unknown; start(t: number): void; stop(t: number): void };
type GainLike = NodeLike & { gain: ParamLike };
type OscLike = NodeLike & { type: string; frequency: ParamLike; start(t: number): void; stop(t: number): void };
export interface AudioContextLike {
  currentTime: number;
  destination: unknown;
  state?: string;
  resume?(): Promise<void> | void;
  createGain(): GainLike;
  createOscillator(): OscLike;
  /** Optional: used only for noise bursts. Without them a noise tone falls back to a short square tick. */
  sampleRate?: number;
  createBuffer?(channels: number, length: number, sampleRate: number): { getChannelData(channel: number): Float32Array };
  createBufferSource?(): BufferSourceLike;
}
type Factory = () => AudioContextLike;

/**
 * True only when the browser says audio may start: the visitor has interacted with this page (User Activation API), or
 * the autoplay policy allows audio contexts. Where neither API exists we do not try, so no warning is ever printed.
 */
type NavigatorAudio = { userActivation?: { hasBeenActive?: boolean }; getAutoplayPolicy?: (kind: string) => string };
export function audioAllowed(): boolean {
  try {
    const nav = (typeof navigator === "undefined" ? undefined : navigator) as NavigatorAudio | undefined;
    if (nav?.userActivation?.hasBeenActive === true) return true;
    return nav?.getAutoplayPolicy?.("audiocontext") === "allowed";
  } catch {
    return false;
  }
}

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

export type Tone = {
  freq: number;
  to?: number;
  at: number;
  dur: number;
  type?: "square" | "sine" | "triangle";
  /** Loudness from 0 to 1 before the master gain (default 1). */
  vol?: number;
  /** A burst of noise instead of a pitched tone (a rattle). `freq` is what the fallback tick plays where noise is not available. */
  noise?: boolean;
};

/** The same "random" numbers every time (a tiny linear congruential generator): a noise burst is a fixed shape, not a random event. */
function noiseData(length: number): Float32Array {
  const data = new Float32Array(length);
  let x = 12345;
  for (let i = 0; i < length; i++) {
    x = (x * 1664525 + 1013904223) >>> 0;
    data[i] = (x / 0xffffffff) * 2 - 1;
  }
  return data;
}

/** What a scheduled run of tones lets its caller do: cut whatever has not finished yet. */
export interface Scheduled {
  stop(): void;
}

/**
 * Plays the tones if the toggle is ON and the browser allows audio now (nothing is created otherwise). True if they were handed to
 * the audio engine. This is how the game sounds in sfx.ts reach the speakers; it never throws or logs.
 */
export function playTones(tones: Tone[]): boolean {
  if (!canAttemptSound()) return false;
  return play(tones);
}

/** Plays the tones; true if they were handed to the audio engine. */
function play(tones: Tone[]): boolean {
  return schedule(tones) !== null;
}

function schedule(tones: Tone[]): Scheduled | null {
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
    const started: Array<{ stop(t: number): void }> = [];
    for (const tone of tones) {
      const env = ctx.createGain();
      const start = base + tone.at;
      const end = start + tone.dur;
      let osc: { connect(to: unknown): unknown; start(t: number): void; stop(t: number): void };
      if (tone.noise && ctx.createBuffer && ctx.createBufferSource) {
        const length = Math.max(1, Math.floor((ctx.sampleRate ?? 22050) * tone.dur));
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate ?? 22050);
        buffer.getChannelData(0).set(noiseData(length));
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        osc = source;
      } else {
        const oscillator = ctx.createOscillator();
        oscillator.type = tone.type ?? "square";
        oscillator.frequency.setValueAtTime(tone.freq, start);
        if (tone.to) oscillator.frequency.exponentialRampToValueAtTime(tone.to, end);
        osc = oscillator;
      }
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(Math.min(1, Math.max(0, tone.vol ?? 1)), start + Math.min(0.01, tone.dur / 4));
      env.gain.linearRampToValueAtTime(0.0001, end);
      osc.connect(env);
      env.connect(master);
      osc.start(start);
      osc.stop(end + 0.02);
      started.push(osc);
    }
    return {
      stop() {
        // Cuts every tone of this run that is still to come or still sounding. Never throws.
        for (const osc of started) {
          try {
            osc.stop(ctx.currentTime);
          } catch {
            // already finished
          }
        }
      },
    };
  } catch {
    context = null;
    master = null;
    return null;
  }
}

/** True when a sound may be attempted now: the toggle is on and the browser allows audio. */
export function canAttemptSound(): boolean {
  return readSoundPref() === "on" && audioAllowed();
}

/** When things happen on the boot screen, in seconds after it opens (BootScreen.tsx owns the numbers; the jingle follows them). */
export interface BootTimeline {
  /** When each typed line starts. */
  lines: readonly number[];
  /** When the loading bar starts to fill, how many segments it has, and how long each segment takes. */
  barStart: number;
  barSegments: number;
  barStep: number;
}

/**
 * The 8-bit boot jingle (about 2.5 seconds, played once, never looping), made of square and triangle waves:
 *  1. a short rising four-note arpeggio as the screen opens (C5 E5 G5 C6, square);
 *  2. a soft blip (triangle) as each line starts to type;
 *  3. a stepped "loading" chirp, one rising square tick per bar segment, so it follows the bar;
 *  4. the rising entry tone at the end is NOT part of this: BootScreen plays `playEntryTone` when the screen ends, so a Skip
 *     or Esc still gets it, and cuts whatever is left of this jingle first.
 * `elapsed` is how many seconds of the boot have already gone by; only the notes still to come are played, shifted to start
 * now (used when the jingle starts late because the browser needed a tap or key press first). Silent, and nothing is created,
 * unless the toggle is ON and the browser allows audio now. Returns a handle to cut it short, or null if nothing was played.
 * Never throws and never logs.
 */
export function playBootJingle(timeline: BootTimeline, elapsed = 0): Scheduled | null {
  if (!canAttemptSound()) return null;
  const tones: Tone[] = [];
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => tones.push({ freq, at: i * 0.06, dur: 0.07, type: "square", vol: 0.9 }));
  timeline.lines.forEach((at, i) => tones.push({ freq: i === timeline.lines.length - 1 ? 1318.5 : 880, at, dur: 0.05, type: "triangle", vol: 0.5 }));
  for (let i = 0; i < timeline.barSegments; i++) tones.push({ freq: 440 + i * 55, at: timeline.barStart + i * timeline.barStep, dur: 0.04, type: "square", vol: 0.6 });
  const remaining = tones.filter((t) => t.at >= elapsed - 1e-6).map((t) => ({ ...t, at: Math.max(0, t.at - elapsed) }));
  return remaining.length > 0 ? schedule(remaining) : null;
}

const UNLOCK_EVENTS = ["pointerdown", "pointerup", "touchend", "keydown"] as const;

/**
 * Arms a ONE-TIME unlock for a browser that blocked audio: the first pointer press or key press (Esc is left to whoever uses it)
 * after which the browser reports that audio may start calls `onUnlock` once, then everything is disarmed. A press that does
 * not yet count as an interaction (a mouse-down on some browsers, a touch-start) keeps it armed for the release that does.
 * Returns a function that disarms it (safe to call twice). Touches no audio and logs nothing.
 */
export function armSoundUnlock(onUnlock: () => void): () => void {
  let armed = true;
  const disarm = () => {
    if (!armed) return;
    armed = false;
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, onEvent, true);
  };
  function onEvent(e: Event) {
    if (!armed) return;
    if (e.type === "keydown" && (e as KeyboardEvent).key === "Escape") return;
    if (!audioAllowed()) return;
    disarm();
    onUnlock();
  }
  for (const type of UNLOCK_EVENTS) document.addEventListener(type, onEvent, true);
  return disarm;
}

/** The short rising entry tone, when the boot screen ends. Silent unless allowed. Never throws. */
export function playEntryTone(): boolean {
  if (!canAttemptSound()) return false;
  return play([{ freq: 220, to: 880, at: 0, dur: 0.45, type: "sine" }]);
}

/** The header toggle's confirmation blip (the click is an interaction, so audio may start). Never throws. */
export function playBlip(): boolean {
  if (!canAttemptSound()) return false;
  return play([{ freq: 1200, at: 0, dur: 0.04 }]);
}
