"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Cursor } from "@/components/hud/Cursor";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { usePrefersReducedMotion } from "@/components/webgl";
import { BOOT_SEEN_KEY, setBootGate } from "@/lib/bootGate";
import { armSoundUnlock, playBootJingle, playEntryTone, readSoundPref, type BootTimeline, type Scheduled } from "@/lib/sound";

/**
 * The start-up screen (DESIGN.md 9.11): a full-screen terminal dialog on the first landing-page visit of each session.
 * It plays by itself and fades into the landing page in under 3 seconds; Esc or Skip ends it at once (a click or tap on the
 * screen does NOT end it: it only unlocks the sound, below). It is rendered only after the page has loaded (never in the server HTML), so search engines and a slow page
 * are never blocked; while open, it covers the page and is the only thing that takes keys (it never edits the page behind it). Under reduced motion it is not shown at all.
 *
 * Sound follows the header toggle and the browser: an 8-bit jingle (arpeggio, a blip per line, a chirp per bar segment) while
 * it plays and a rising entry tone as it ends (src/lib/sound.ts). On load it tries to play. If the browser blocks audio it stays
 * silent without any error, and the first press or key while the screen is open unlocks the audio and plays the jingle from
 * where the boot has got to. OFF means the audio engine is never created or touched. Nothing plays after the screen ends.
 */
const SEEN_KEY = BOOT_SEEN_KEY;
let seenInMemory = false;

function hasSeen(): boolean {
  if (seenInMemory) return true;
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}
function markSeen(): void {
  seenInMemory = true;
  try {
    window.sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Storage blocked: "once per session" then means once per page load.
  }
}
export function resetBootForTests(): void {
  seenInMemory = false;
}

/** The timeline in seconds. Typing, a short hold, then the fade: all of it under 3 seconds (a test checks). */
const LINES = [
  { text: "> INITIALISING GEODOMINION", delay: 0.1 },
  { text: "> LOADING 10 NATIONS", delay: 0.95 },
  { text: "> LINK ESTABLISHED", delay: 1.75 },
] as const;
const BAR_START = 1.0;
const BAR_SEGMENTS = 10;
const BAR_STEP = 0.07;
const CHAR_SECONDS = 0.03;
const TYPED = Math.max(...LINES.map((l) => l.delay + l.text.length * CHAR_SECONDS), BAR_START + BAR_SEGMENTS * BAR_STEP);
const HOLD = 0.25;
export const FADE_MS = 300;
/** When the fade starts (ms after opening) and when the screen is gone. */
export const BOOT_FADE_AT_MS = Math.round((TYPED + HOLD) * 1000);
export const BOOT_TOTAL_MS = BOOT_FADE_AT_MS + FADE_MS;
/** What the jingle follows: the same numbers that drive the typing and the bar. */
const TIMELINE: BootTimeline = { lines: LINES.map((l) => l.delay), barStart: BAR_START, barSegments: BAR_SEGMENTS, barStep: BAR_STEP };

export function BootScreen() {
  const reduced = usePrefersReducedMotion();
  const [phase, setPhase] = useState<"closed" | "open" | "leaving">("closed");
  const ref = useRef<HTMLDivElement>(null);
  const ended = useRef(false);
  const jingle = useRef<Scheduled | null>(null);
  const openedAt = useRef(0);
  const disarm = useRef<(() => void) | null>(null);

  // Leaving the page (or any unmount) never leaves the page hidden.
  useEffect(
    () => () => {
      setBootGate(null);
      disarm.current?.();
      jingle.current?.stop();
    },
    [],
  );

  useEffect(() => {
    // After mount only, so the server HTML and the first paint never contain the dialog. Only ever on the landing page.
    if (window.location.pathname !== "/" || hasSeen()) {
      setBootGate(null);
      return;
    }
    markSeen();
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setBootGate(null);
      playEntryTone(); // no boot screen at all; the entry tone still follows the toggle
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhase("open");
    openedAt.current = Date.now();
    jingle.current = playBootJingle(TIMELINE);
    if (!jingle.current && readSoundPref() === "on") {
      // Blocked (or not allowed yet): stay silent, and let the first press or key while the screen is open unlock it.
      disarm.current = armSoundUnlock(() => {
        disarm.current = null;
        if (!ended.current) jingle.current = playBootJingle(TIMELINE, (Date.now() - openedAt.current) / 1000);
      });
    }
  }, []);

  /** Ends the boot once: the entry tone is attempted now (never later), then the screen fades or closes. */
  const end = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    disarm.current?.(); // no unlock after the end: nothing plays late
    disarm.current = null;
    jingle.current?.stop(); // and whatever is left of the jingle is cut
    jingle.current = null;
    playEntryTone();
    setBootGate(reduced ? null : "leaving"); // the page shows through the fading screen; the canvases wait until it is gone
    setPhase(reduced ? "closed" : "leaving");
  }, [reduced]);

  // It plays by itself: the fade starts when the typing is done.
  useEffect(() => {
    if (phase !== "open") return undefined;
    const id = window.setTimeout(end, BOOT_FADE_AT_MS);
    return () => window.clearTimeout(id);
  }, [phase, end]);

  useEffect(() => {
    if (phase !== "leaving") return undefined;
    const id = window.setTimeout(() => {
      setBootGate(null);
      setPhase("closed");
    }, FADE_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  // While it is on screen: Esc ends it, Tab stays on Skip, focus starts on Skip. It changes nothing outside its own markup: the
  // header, main, footer and body belong to other components (and to the server HTML), so it never sets inert or overflow on them.
  // The full-screen overlay catches every pointer, aria-modal tells screen readers the rest of the page is out of play.
  const showing = phase !== "closed";
  useEffect(() => {
    if (!showing) return undefined;
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        end();
      } else if (e.key === "Tab") {
        e.preventDefault(); // Skip is the only control
        ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [showing, end]);

  if (!showing) return null;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby="boot-title"
      data-testid="boot-screen"
      data-leaving={phase === "leaving" ? "" : undefined}
      className="boot-overlay scanlines fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-bg"
    >
      <h2 id="boot-title" className="sr-only">
        GeoDominion is starting. Press Escape or Skip to go straight to the page.
      </h2>
      <div className="flex justify-end p-4">
        <Button variant="secondary" size="sm" onClick={end}>
          Skip
        </Button>
      </div>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 pb-16 font-mono text-sm uppercase tracking-[0.08em] text-muted-foreground">
        <p>
          <span className="boot-line" style={{ "--n": LINES[0].text.length, "--d": `${LINES[0].delay}s` } as React.CSSProperties}>
            {LINES[0].text}
          </span>
        </p>
        <div className="boot-bar" style={{ "--bar-d": `${BAR_START}s` } as React.CSSProperties}>
          <p className="mb-2">
            <span className="boot-line" style={{ "--n": LINES[1].text.length, "--d": `${LINES[1].delay}s` } as React.CSSProperties}>
              {LINES[1].text}
            </span>
          </p>
          <SegmentedBar label="Loading nations" value={BAR_SEGMENTS} max={BAR_SEGMENTS} segments={BAR_SEGMENTS} valueText="10/10" />
        </div>
        <p className="text-text">
          <span className="boot-line" style={{ "--n": LINES[2].text.length, "--d": `${LINES[2].delay}s` } as React.CSSProperties}>
            {LINES[2].text}
          </span>
          <Cursor />
        </p>
      </div>
    </div>
  );
}
