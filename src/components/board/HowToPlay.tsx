"use client";

import { useState } from "react";
import { TerminalChoice } from "@/components/hud/TerminalChoice";

/** Remembered per browser (not per account). */
export const HOW_TO_PLAY_KEY = "geodominion:how-to-play:v1";

const seen = (): boolean => {
  try {
    return window.localStorage.getItem(HOW_TO_PLAY_KEY) === "1";
  } catch {
    return false; // storage blocked: show it, and it simply comes back next time
  }
};

/**
 * A short, dismissible "how to play" for the person's first game in this browser: three lines, shown once. Dismissing
 * writes a flag to localStorage (every access is in try/catch, so a blocked store only means it shows again later).
 */
export function HowToPlay() {
  const [open, setOpen] = useState(() => typeof window !== "undefined" && !seen());
  if (!open) return null;
  const dismiss = () => {
    try {
      window.localStorage.setItem(HOW_TO_PLAY_KEY, "1");
    } catch {
      // nothing to do: it is hidden for this visit
    }
    setOpen(false);
  };
  return (
    <section aria-label="How to play" data-testid="how-to-play" className="mt-4 flex flex-col gap-3 border border-line-strong bg-surface-1 p-3 md:flex-row md:items-start md:justify-between">
      <ol className="flex list-none flex-col gap-1 font-mono text-sm text-text">
        <li>1. Each turn: place reinforcements (from round 2), attack once if you like, and move soldiers between your countries.</li>
        <li>2. To attack, pick one of your countries with 2 or more soldiers, then any country you do not own. Dice decide each round.</li>
        <li>3. Conquer all ten countries to win. The line marked WHAT NOW? always tells you the next step.</li>
      </ol>
      <div className="md:w-40 md:shrink-0">
        <TerminalChoice onClick={dismiss}>Got it</TerminalChoice>
      </div>
    </section>
  );
}
