"use client";

import { useEffect, useRef, useState } from "react";
import Radar from "@/components/Radar";
import { hasWebGL2, useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";
import { CANVAS_PRIORITY, useCanvasTurn } from "@/components/useCanvasTurn";

/**
 * The React Bits Radar inside a dark panel (DESIGN.md 9.7, "How it works"). `RADAR_COLOR` is the DESIGN.md --phosphor value
 * (a test keeps them equal; the canvas cannot read CSS variables). What the vendor file already does: it stops when the
 * tab is hidden and when scrolled off screen. What it does not: re-read reduced motion after mount, so this wrapper
 * re-mounts it when that setting changes. The radar has the highest priority in the one-heavy-animation rule (useCanvasTurn): it sweeps
 * whenever any part of it is on screen and motion is allowed, and the hero pauses meanwhile.
 * One contact per nation (10). Without WebGL2 the dark panel stays flat.
 */
export const RADAR_COLOR = "#0bd937";

export function RadarScope({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  const narrow = useNarrowScreen();
  const ref = useRef<HTMLDivElement>(null);
  const myTurn = useCanvasTurn(ref, !reduced, CANVAS_PRIORITY.radar);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(hasWebGL2());
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="radar-scope"
      data-motion={reduced ? "still" : "animated"}
      className={["pointer-events-none relative overflow-hidden", className].filter(Boolean).join(" ")}
    >
      {supported ? (
        <Radar
          key={reduced ? "still" : "animated"}
          color={RADAR_COLOR}
          mode="sweep"
          targets={10}
          mouseInteraction
          intro={!reduced}
          dpr={narrow ? 1.5 : undefined}
          paused={!reduced && !myTurn}
        />
      ) : null}
    </div>
  );
}
