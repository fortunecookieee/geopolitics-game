"use client";

import { useEffect, useRef, useState } from "react";
import Dither from "@/components/Dither";
import { useSoftClub } from "@/components/ThemeFromUrl";
import { CANVAS_PRIORITY, useCanvasTurn } from "@/components/useCanvasTurn";
import { hasWebGL2, useFinePointer, useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";

/**
 * The page background (DESIGN.md 9.8): one React Bits Dither canvas, fixed and viewport-sized, behind all content. It
 * replaced the old hero-only background. The fade to black down the page is a separate CSS overlay (PageFade), so this
 * layer never listens to scroll.
 *
 * - Colours: waves in --dither-wave (DITHER_WAVE, #9cae86) on the page black (DITHER_BACKGROUND); a test keeps them equal
 *   to the tokens (the canvas cannot read CSS variables). Strength: --bg-strength (opacity of the whole layer).
 * - Props: the owner's (bayer, 4 colour levels, pixel size 2 on desktop / 3 on phones, wave speed 0.05, frequency 3,
 *   amplitude 0.3, erase with radius 0.3, scale 0.75). The erase effect only runs with a fine pointer (mouse or
 *   trackpad), never on touch, and never under reduced motion; the vendor listens on window, so the canvas itself
 *   ignores the pointer.
 * - Limits: pixel ratio 1 on phones and 1.5 on desktop; at most 30 frames a second on phones; it stops when the tab is
 *   hidden; while the radar is on screen (the radar has priority, useCanvasTurn) it slows to 15 frames a second instead of
 *   stopping, and speeds up again after; reduced motion = one still frame.
 * - Failure: if WebGL2 cannot be created, a shader fails or the context is lost, the vendor reports it (`onFailure`,
 *   silent) and this shows the static CSS dither (`bg-dither-fallback`) instead, so the page is never plain.
 */
export const DITHER_WAVE = "#9cae86";
export const DITHER_BACKGROUND = "#070707";
/** The experimental soft-club theme (DESIGN.md 9.16): ice-blue waves on porcelain. Only the colour props change. */
export const SOFT_CLUB_DITHER_WAVE = "#B9DFF5";
export const SOFT_CLUB_DITHER_BACKGROUND = "#F4F6F8";

/**
 * While the radar is on screen it has priority (useCanvasTurn): the background does not stop, it slows to this many frames a
 * second, so the radar gets the GPU and the waves keep moving. (It used to freeze completely, and on a large screen the
 * radar is in view from the first moment, so the background never moved except under the mouse. Owner, 2026-10-27.)
 */
export const YIELD_FPS = 15;

export function BackgroundDither() {
  const reduced = usePrefersReducedMotion();
  const narrow = useNarrowScreen();
  const fine = useFinePointer();
  const soft = useSoftClub();
  const ref = useRef<HTMLDivElement>(null);
  const myTurn = useCanvasTurn(ref, !reduced, CANVAS_PRIORITY.hero);
  const [webgl, setWebgl] = useState<"checking" | "yes" | "no">("checking");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Checked after mount so the server and the first paint agree (both show the static fallback).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWebgl(hasWebGL2() ? "yes" : "no");
  }, []);

  const live = webgl === "yes" && !failed;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="background-dither"
      data-mode={live ? "webgl" : "fallback"}
      data-motion={reduced ? "still" : "animated"}
      className="pointer-events-none fixed inset-0 -z-20 bg-bg"
    >
      {live ? (
        <div className="absolute inset-0 [opacity:var(--bg-strength)]">
          <Dither
            key={reduced ? "still" : "animated"}
            waveColor={soft ? SOFT_CLUB_DITHER_WAVE : DITHER_WAVE}
            backgroundColor={soft ? SOFT_CLUB_DITHER_BACKGROUND : DITHER_BACKGROUND}
            ditherMode="bayer"
            colorNum={4}
            pixelSize={narrow ? 3 : 2}
            waveSpeed={0.05}
            waveFrequency={3}
            waveAmplitude={0.3}
            enableMouseInteraction={fine && !reduced}
            mouseEffect="erase"
            mouseRadius={0.3}
            scale={0.75}
            intro={!reduced}
            dpr={narrow ? 1 : 1.5}
            maxFps={myTurn ? (narrow ? 30 : undefined) : YIELD_FPS}
            disableAnimation={false}
            onFailure={() => setFailed(true)}
          />
        </div>
      ) : (
        <div data-testid="background-dither-fallback" className="bg-dither-fallback absolute inset-0" />
      )}
    </div>
  );
}
