"use client";

import { useEffect, useRef, useState } from "react";
import Dither from "@/components/Dither";
import { useCanvasTurn } from "@/components/useCanvasTurn";
import { hasWebGL2, useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";

/**
 * The hero background (DESIGN.md 9.7): the React Bits Dither on the page black. Landing page and victory/defeat screen
 * only, never behind the board, forms or the log.
 *
 * What the React Bits file already does: it stops when the tab is hidden and when scrolled off screen, and draws a
 * single still frame when the user prefers reduced motion. What it does NOT do: re-read that preference after mount, so
 * this wrapper re-mounts it (`key`) when the setting changes. The one-canvas-at-a-time rule (useCanvasTurn) freezes the
 * waves with `disableAnimation` while the Radar is the canvas on screen. Without WebGL2 nothing is drawn and the dark
 * page shows.
 *
 * Colours are hex because the canvas cannot read CSS variables. The palette runs from dark to light (the component
 * maps the waves onto it): it starts at --bg and ends at one decorative accent (--amber or --lime, landing and victory
 * only). A test keeps those ends equal to the tokens. Every other prop is the owner's usage example.
 */
/** A: deep, desaturated greens with grey-green, and a little amber on the peaks. */
export const DITHER_PALETTE_A = ["#070707", "#0a1f13", "#0e3a22", "#17613a", "#17613a", "#6f8a78", "#ffb000"] as const;
/** B: grey-greens with lime highlights on the peaks. */
export const DITHER_PALETTE_B = ["#070707", "#0f1713", "#1d2b24", "#34493d", "#34493d", "#6f8577", "#b6f23a"] as const;
export const DITHER_PALETTE = DITHER_PALETTE_A;

export function DitherBackdrop({ className, palette = DITHER_PALETTE }: { className?: string; palette?: readonly string[] }) {
  const reduced = usePrefersReducedMotion();
  const narrow = useNarrowScreen();
  const ref = useRef<HTMLDivElement>(null);
  const myTurn = useCanvasTurn(ref, !reduced);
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
          palette={[...palette]}
          waveColor={palette[palette.length - 1]}
          backgroundColor={palette[0]}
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
