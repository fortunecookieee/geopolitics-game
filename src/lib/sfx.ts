// Game sound effects (task 8.12, DESIGN.md 9.11 and 9.23). Every sound is a short list of Web Audio tones and noise bursts, made
// on the spot by the engine in sound.ts: no sound files, no packages. The rules live there and here, not in the screens:
//   - the SOUND toggle is the only control; OFF means the audio engine is never created or touched;
//   - nothing plays before the visitor has interacted with the page (the browser says so), and a blocked or missing audio engine
//     is silent: no throw, no console message;
//   - the master gain is at most 0.15 and every note here is at most 1 of it; nothing loops;
//   - at most MAX_SOUNDS_PER_SECOND sounds in any one second, whatever asks for them;
//   - reduced motion does not change sound;
//   - every sound is under about a second except the victory fanfare (GAME_WIN_MAX_SECONDS).
import { playTones, type Tone } from "@/lib/sound";

/** The victory fanfare is the one long sound: a rising arpeggio then a held chord. */
export const GAME_WIN_MAX_SECONDS = 2;

export type SfxName = "yourTurn" | "attackStart" | "diceRoll" | "dieWin" | "dieLoss" | "conquest" | "conquered" | "gameWin" | "gameLoss" | "click" | "rivalTick";

/** A short rattle: four tiny noise bursts in a row. Used for every dice roll. */
const rattle: Tone[] = [0, 0.045, 0.09, 0.135].map((at) => ({ freq: 2400, at, dur: 0.03, noise: true, vol: 0.5 }));

/**
 * THE SOUNDS: one entry per event, each a list of tones (`at` = seconds from now, `dur` = length, `vol` = loudness 0 to 1 of the
 * master gain). Change a sound by editing its line; the tests check every name has one and that none is too long or too loud.
 */
export const SFX: Record<SfxName, Tone[]> = {
  // Your turn begins: two rising soft notes.
  yourTurn: [
    { freq: 523.25, at: 0, dur: 0.1, type: "triangle", vol: 0.7 },
    { freq: 783.99, at: 0.11, dur: 0.16, type: "triangle", vol: 0.7 },
  ],
  // An attack starts (yours or one against you): a falling zap with a puff of noise.
  attackStart: [
    { freq: 660, to: 165, at: 0, dur: 0.16, type: "square", vol: 0.6 },
    { freq: 1800, at: 0, dur: 0.05, noise: true, vol: 0.4 },
  ],
  // A dice roll: the rattle.
  diceRoll: rattle,
  // One die's result: a small high tick for a win, a lower one for a loss.
  dieWin: [{ freq: 1320, at: 0, dur: 0.05, type: "triangle", vol: 0.6 }],
  dieLoss: [{ freq: 440, at: 0, dur: 0.07, type: "triangle", vol: 0.6 }],
  // You conquer a country: a quick rising four-note arpeggio.
  conquest: [523.25, 659.25, 783.99, 1046.5].map((freq, i) => ({ freq, at: i * 0.07, dur: 0.09, type: "square" as const, vol: 0.7 })),
  // A country of yours is conquered: three falling notes.
  conquered: [440, 349.23, 261.63].map((freq, i) => ({ freq, at: i * 0.12, dur: 0.16, type: "triangle" as const, vol: 0.7 })),
  // You win the game: a rising arpeggio (C, E, G, C, E, G) that ends on a held C major chord, about 1.9 s in all.
  gameWin: [
    ...[523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].map((freq, i) => ({ freq, at: i * 0.11, dur: 0.14, type: "square" as const, vol: 0.5 })),
    ...[523.25, 659.25, 783.99, 1046.5].map((freq) => ({ freq, at: 0.8, dur: 1.1, type: "triangle" as const, vol: 0.38 })),
  ],
  // You lose the game: slow falling notes.
  gameLoss: [
    { freq: 392, at: 0, dur: 0.25, type: "triangle", vol: 0.7 },
    { freq: 329.63, at: 0.28, dur: 0.25, type: "triangle", vol: 0.7 },
    { freq: 261.63, at: 0.56, dur: 0.5, type: "triangle", vol: 0.7 },
  ],
  // A press on a main button: a very short soft click.
  click: [{ freq: 1800, at: 0, dur: 0.018, type: "square", vol: 0.3 }],
  // A rival's event during playback: one quiet tick.
  rivalTick: [{ freq: 700, at: 0, dur: 0.02, type: "triangle", vol: 0.2 }],
};

// ---------------------------------------------------------------- the rate limit

/** No more than this many sounds in any one second, in total. */
export const MAX_SOUNDS_PER_SECOND = 4;
/** Rivals' ticks use at most this many of them, so the sounds that matter always find room. */
const MAX_TICKS_PER_SECOND = 2;

let clock: () => number = () => Date.now();
let recent: Array<{ at: number; tick: boolean }> = [];

/** Tests give the limiter their own clock and start it empty. */
export function resetSfxForTests(now: (() => number) | null = null): void {
  clock = now ?? (() => Date.now());
  recent = [];
  tickCounter = 0;
  lastDefenderOwner = null;
}

/** Plays one named sound if the rules allow: toggle ON, browser allows audio, and under the rate limit. True if it was played. */
export function playSfx(name: SfxName): boolean {
  return playTonesLimited(SFX[name], name === "rivalTick");
}

function playTonesLimited(tones: Tone[], tick: boolean): boolean {
  const now = clock();
  recent = recent.filter((r) => now - r.at < 1000);
  if (recent.length >= MAX_SOUNDS_PER_SECOND) return false;
  if (tick && recent.filter((r) => r.tick).length >= MAX_TICKS_PER_SECOND) return false;
  if (!playTones(tones)) return false;
  recent.push({ at: now, tick });
  return true;
}

// ---------------------------------------------------------------- from a game event to a sound

export interface SfxEvent {
  type: string;
  actorId: string | null;
  payload: Record<string, unknown>;
}

export interface SfxContext {
  /** The owner's in-game player id, or null for a spectator (who only hears the quiet rival ticks). */
  humanId: string | null;
  /** The playback speed: rivals' ticks are every event at 1, every second event at 2, none at 4 (and none for SKIP). */
  speed: 1 | 2 | 4;
}

let tickCounter = 0;
let lastDefenderOwner: string | null = null;

/**
 * The sound for one game event as it appears on screen. Your own events and events against you make their own sounds at every
 * speed; everything else a rival does is a single quiet tick, thinned out by the speed. A roll you are in is the rattle followed
 * by one tick per dice pair (high for a pair you won, low for one you lost), played as ONE sound for the rate limit.
 */
export function playEventSound(e: SfxEvent, ctx: SfxContext): boolean {
  const me = ctx.humanId;
  const p = e.payload;
  const mine = me !== null && e.actorId === me;
  if (e.type === "battle_round") lastDefenderOwner = typeof p.defenderOwnerId === "string" ? p.defenderOwnerId : null;
  const againstMe = me !== null && lastDefenderOwner === me;

  switch (e.type) {
    case "turn_started":
      if (me !== null && p.playerId === me) return playSfx("yourTurn");
      break;
    case "attack_started":
      if (mine) return playSfx("attackStart"); // an attack on you is heard in the roll that follows
      break;
    case "battle_round":
      if (mine || againstMe) return playTonesLimited(diceRoll(p, mine), false);
      break;
    case "conquest":
      if (mine) return playSfx("conquest");
      if (againstMe) return playSfx("conquered");
      break;
    case "game_over":
      if (me !== null) return playSfx(p.status === "won" ? "gameWin" : "gameLoss");
      break;
    case "reinforcements_placed":
    case "transfer":
      if (mine) return false; // your own placing is silent; the buttons click
      break;
    default:
      break;
  }
  return rivalTick(ctx.speed);
}

/** The rattle, then a tick per dice pair after it (high if the pair went the way of the side that is mine, low if not). */
function diceRoll(p: Record<string, unknown>, iAmAttacker: boolean): Tone[] {
  const pairs = Array.isArray(p.pairings) ? (p.pairings as { winner?: unknown }[]) : [];
  const mineWins = iAmAttacker ? "attacker" : "defender";
  const ticks: Tone[] = pairs.slice(0, 3).map((pair, i) => {
    const tone = SFX[pair.winner === mineWins ? "dieWin" : "dieLoss"][0];
    return { ...tone, at: 0.2 + i * 0.09 };
  });
  return [...SFX.diceRoll, ...ticks];
}

function rivalTick(speed: 1 | 2 | 4): boolean {
  if (speed === 4) return false;
  tickCounter += 1;
  if (speed === 2 && tickCounter % 2 === 0) return false;
  return playSfx("rivalTick");
}
