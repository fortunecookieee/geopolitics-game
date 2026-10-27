"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Cursor } from "@/components/hud/Cursor";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { usePrefersReducedMotion } from "@/components/webgl";
import { playBootSequence, writeSoundPref } from "@/lib/sound";

/**
 * The start-up screen (DESIGN.md 9.11): a full-screen terminal dialog on the first visit of each session, landing page only.
 * A click on a choice is what lets the browser play audio, so the choices are there from the first frame and never wait
 * for the typing. It is rendered only after the page has loaded (so search engines and a slow page are never blocked),
 * traps focus while open, and puts the rest of the page out of reach (`inert`) until it closes.
 */
const SEEN_KEY = "geodominion:boot-seen";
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

/** The typing timeline in seconds. The whole animation is under 3 seconds (a test checks BOOT_TOTAL_MS). */
const LINES = [
  { text: "> INITIALISING GEODOMINION", delay: 0.1 },
  { text: "> LOADING 10 NATIONS", delay: 0.95 },
  { text: "> LINK ESTABLISHED", delay: 1.75 },
] as const;
const BAR_START = 1.0;
const BAR_SEGMENTS = 10;
const BAR_STEP = 0.07;
const CHAR_SECONDS = 0.03;
export const BOOT_TOTAL_MS = Math.round(
  Math.max(...LINES.map((l) => l.delay + l.text.length * CHAR_SECONDS), BAR_START + BAR_SEGMENTS * BAR_STEP) * 1000,
);

const FADE_MS = 450;

export function BootScreen() {
  const reduced = usePrefersReducedMotion();
  const [phase, setPhase] = useState<"closed" | "open" | "leaving">("closed");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // After mount only, so the server HTML and the first paint never contain the dialog.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!hasSeen()) setPhase("open");
  }, []);

  const choose = (sound: boolean) => {
    if (phase !== "open") return;
    markSeen();
    writeSoundPref(sound ? "on" : "off");
    if (sound) playBootSequence(); // inside the click, which is what allows audio
    setPhase(reduced ? "closed" : "leaving");
  };
  const chooseRef = useRef(choose);
  useEffect(() => {
    chooseRef.current = choose;
  });

  // Leaving: close when the fade ends (a timer as a fallback for browsers that skip the transition event).
  useEffect(() => {
    if (phase !== "leaving") return undefined;
    const id = window.setTimeout(() => setPhase("closed"), FADE_MS + 100);
    return () => window.clearTimeout(id);
  }, [phase]);

  // While open: the page behind is inert and does not scroll, Esc enters silent, and Tab stays inside.
  useEffect(() => {
    if (phase === "closed") return undefined;
    const behind = Array.from(document.querySelectorAll<HTMLElement>("body > header, body > main, main")).filter(
      (el, i, all) => all.indexOf(el) === i,
    );
    behind.forEach((el) => el.setAttribute("inert", ""));
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        chooseRef.current(false);
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const items = Array.from(ref.current.querySelectorAll<HTMLElement>("button"));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !ref.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !ref.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      behind.forEach((el) => el.removeAttribute("inert"));
      document.body.style.overflow = previousOverflow;
    };
  }, [phase === "closed"]); // eslint-disable-line react-hooks/exhaustive-deps

  if (phase === "closed") return null;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby="boot-title"
      data-testid="boot-screen"
      data-leaving={phase === "leaving" ? "" : undefined}
      className="boot-overlay scanlines fixed inset-0 z-50 flex flex-col overflow-y-auto bg-bg"
    >
      <h2 id="boot-title" className="sr-only">
        GeoDominion start-up. Choose to enter with sound or silent. Escape enters silent.
      </h2>
      <div className="flex justify-end p-4">
        <Button variant="secondary" size="sm" onClick={() => choose(false)}>
          Skip
        </Button>
      </div>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 pb-16 font-mono text-sm uppercase tracking-[0.08em]">
        <p className="text-amber">
          <span className="boot-line" style={{ "--n": LINES[0].text.length, "--d": `${LINES[0].delay}s` } as React.CSSProperties}>
            {LINES[0].text}
          </span>
        </p>
        <div className="boot-bar [--bar:var(--lime)]" style={{ "--bar-d": `${BAR_START}s` } as React.CSSProperties}>
          <p className="mb-2 text-amber">
            <span className="boot-line" style={{ "--n": LINES[1].text.length, "--d": `${LINES[1].delay}s` } as React.CSSProperties}>
              {LINES[1].text}
            </span>
          </p>
          <SegmentedBar label="Loading nations" value={BAR_SEGMENTS} max={BAR_SEGMENTS} segments={BAR_SEGMENTS} valueText="10/10" />
        </div>
        <p className="text-lime">
          <span className="boot-line" style={{ "--n": LINES[2].text.length, "--d": `${LINES[2].delay}s` } as React.CSSProperties}>
            {LINES[2].text}
          </span>
          <Cursor />
        </p>
        <div className="mt-4 flex max-w-sm flex-col gap-3">
          <TerminalChoice primary autoFocus onClick={() => choose(true)}>
            Enter with sound
          </TerminalChoice>
          <TerminalChoice onClick={() => choose(false)}>Enter silent</TerminalChoice>
        </div>
      </div>
    </div>
  );
}
