"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Dither from "@/components/Dither";
import { isScrolling, subscribeScrolling } from "@/lib/scrollState";
import { hasWebGL2, useBootPending, useFinePointer, useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";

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
 *   hidden; slows to SCROLL_FPS (12) while the page is being scrolled (src/lib/scrollState.ts); reduced motion = one still frame.
 * - Failure: if WebGL2 cannot be created, a shader fails or the context is lost, the vendor reports it (`onFailure`,
 *   silent) and this shows the static CSS dither (`bg-dither-fallback`) instead, so the page is never plain.
 */
export const DITHER_WAVE = "#9cae86";
export const DITHER_BACKGROUND = "#070707";

/** While the page is being scrolled the waves slow to this many frames a second (the scroll itself gets the GPU), then speed up again. */
export const SCROLL_FPS = 12;

export function BackgroundDither() {
  const scrolling = useSyncExternalStore(subscribeScrolling, isScrolling, () => false);
  const reduced = usePrefersReducedMotion();
  const booting = useBootPending(); // the canvas does not start until the boot screen has ended
  const narrow = useNarrowScreen();
  const fine = useFinePointer();
  const ref = useRef<HTMLDivElement>(null);
  const [webgl, setWebgl] = useState<"checking" | "yes" | "no">("checking");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Checked after mount so the server and the first paint agree (both show the static fallback).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWebgl(hasWebGL2() ? "yes" : "no");
  }, []);

  const live = webgl === "yes" && !failed && !booting;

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
            waveColor={DITHER_WAVE}
            backgroundColor={DITHER_BACKGROUND}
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
            maxFps={scrolling ? SCROLL_FPS : narrow ? 30 : undefined}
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
