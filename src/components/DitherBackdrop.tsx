"use client";

import { useEffect, useRef, useState } from "react";
import Dither from "@/components/Dither";
import { CANVAS_PRIORITY, useCanvasTurn } from "@/components/useCanvasTurn";
import { hasWebGL2, useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";

/**
 * The hero background (DESIGN.md 9.7): the React Bits Dither on the page black. Landing page and victory/defeat screen
 * only, never behind the board, forms or the log.
 *
 * What the React Bits file already does: it stops when the tab is hidden and when scrolled off screen, and draws a
 * single still frame when the user prefers reduced motion. What it does NOT do: re-read that preference after mount, so
 * this wrapper re-mounts it (`key`) when the setting changes. The one-heavy-animation-at-a-time rule (useCanvasTurn)
 * freezes the waves with `disableAnimation` while the radar is on screen, and they resume when it leaves. Without WebGL2 nothing is drawn and the dark
 * page shows.
 *
 * Colours are hex because the canvas cannot read CSS variables. They are the owner's (2026-10-27): olive waves
 * `#8fb655` on the page black (--bg; the owner agreed to it in place of the example's tinted `#120f17`, so there is no
 * seam with the page). Every other prop is the owner's usage example.
 */
export const DITHER_WAVE = "#8fb655";
export const DITHER_BACKGROUND = "#070707";

export function DitherBackdrop({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  const narrow = useNarrowScreen();
  const ref = useRef<HTMLDivElement>(null);
  const myTurn = useCanvasTurn(ref, !reduced, CANVAS_PRIORITY.hero);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    // Checked after mount so the server and the first browser paint agree.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(hasWebGL2());
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="dither-backdrop"
      data-motion={reduced ? "still" : "animated"}
      className={["pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-bg", className].filter(Boolean).join(" ")}
    >
      {supported ? (
        <Dither
          key={reduced ? "still" : "animated"}
          waveColor={DITHER_WAVE}
          backgroundColor={DITHER_BACKGROUND}
          ditherMode="bayer"
          colorNum={4}
          pixelSize={2}
          waveSpeed={0.05}
          waveFrequency={3}
          waveAmplitude={0.3}
          mouseEffect="erase"
          mouseRadius={0.3}
          intro={!reduced}
          dpr={narrow ? 1.5 : undefined}
          disableAnimation={!reduced && !myTurn}
        />
      ) : null}
    </div>
  );
}
