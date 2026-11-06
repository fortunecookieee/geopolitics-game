"use client";

import { useEffect, useState } from "react";
import Grainient from "@/components/vendor/Grainient";
import { GAME_BG_PALETTE, GAME_BG_SETTINGS } from "@/lib/gameBackground";
import { isScrolling, subscribeScrolling } from "@/lib/scrollState";

/**
 * The game board's live background (DESIGN.md 9.38): the vendored React Bits Grainient in dark orange, fixed behind the page. It sits ABOVE the
 * static CSS dither (`board-backdrop`), which stays underneath as the fallback: until the Grainient has drawn its first frame its canvas is
 * transparent, so the dither shows; if WebGL2 is missing, a shader fails or the context is lost, the Grainient is removed and the dither stays.
 * Once it is live, a veil and the vignette (`board-shade`) go over it so text that sits straight on the background stays readable. Plain markup
 * on the server (nothing to hydrate); the drawing starts after mount; it draws once under reduced motion, at most 30 times a second otherwise,
 * not at all while the page scrolls, off screen or in a hidden tab, and it never listens to the pointer.
 */
export function GameBackground({ shade = "board" }: { shade?: "board" | "result" } = {}) {
  const [state, setState] = useState<"pending" | "live" | "failed">("pending");
  useEffect(() => subscribeScrolling(() => {}), []); // keeps the shared scroll listener on while the background runs
  return (
    <>
      <div aria-hidden="true" data-testid="game-grainient" data-state={state} className="pointer-events-none fixed inset-0 -z-[9]">
        {state === "failed" ? null : (
          <Grainient
            colors={[...GAME_BG_PALETTE]}
            {...GAME_BG_SETTINGS}
            pauseWhile={isScrolling}
            onReady={() => setState("live")}
            onFailure={() => setState("failed")}
          />
        )}
      </div>
      {state === "live" ? <div aria-hidden="true" data-testid="game-shade" className={shade === "result" ? "result-shade" : "board-shade"} /> : null}
    </>
  );
}
