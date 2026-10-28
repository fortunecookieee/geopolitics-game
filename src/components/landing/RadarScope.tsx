"use client";

import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import Radar from "@/components/Radar";
import { hasWebGL2, useBootPending, useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";
import { CANVAS_PRIORITY, useCanvasTurn } from "@/components/useCanvasTurn";
import { RadarFallback } from "./RadarFallback";

/**
 * The radar in "How it works" (DESIGN.md 9.7). It always shows something:
 * - the React Bits Radar (WebGL) when it can draw and motion is allowed. `RADAR_COLOR` is the radar's own original green
 *   (a test pins it; it is no longer the --phosphor token, since the interface green became calmer). It has the highest priority in the
 *   one-heavy-animation rule (useCanvasTurn): it sweeps whenever any part of it is on screen, and the hero pauses.
 * - the static SVG radar (RadarFallback) before WebGL has been checked, when WebGL2 is missing, when the radar reports
 *   a failure (no context, a shader that does not compile, a lost context; the vendor file's `onFailure`), if it throws
 *   while rendering, and under reduced motion. Failures are silent: nothing is written to the console.
 * The box is square from its width with a minimum height, so it is never zero-sized on a phone; the canvas pixel ratio
 * is capped at 1.5 on phones.
 */
export const RADAR_COLOR = "#0bd937"; // the radar keeps its original brighter green (owner, 2026-10-27: the calmer interface green does not touch it)

/** Catches a render error in the vendor radar and switches to the fallback (no console output of its own). */
class RadarBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function RadarScope({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  const booting = useBootPending(); // the radar does not start until the boot screen has ended
  const narrow = useNarrowScreen();
  const ref = useRef<HTMLDivElement>(null);
  const myTurn = useCanvasTurn(ref, !reduced, CANVAS_PRIORITY.radar);
  const [webgl, setWebgl] = useState<"checking" | "yes" | "no">("checking");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Checked after mount so the server and the first paint agree (both show the fallback).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWebgl(hasWebGL2() ? "yes" : "no");
  }, []);

  // The fallback's CSS sweep runs only while the radar is on screen.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver((list) => {
      if (list[list.length - 1].isIntersecting) el.removeAttribute("data-offscreen");
      else el.setAttribute("data-offscreen", "");
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const live = webgl === "yes" && !failed && !reduced && !booting;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="radar-scope"
      data-motion={reduced ? "still" : "animated"}
      data-mode={live ? "webgl" : "fallback"}
      className={["pointer-events-none relative aspect-square min-h-60 w-full overflow-hidden", className].filter(Boolean).join(" ")}
    >
      {live ? (
        <RadarBoundary onError={() => setFailed(true)}>
          <Radar
            color={RADAR_COLOR}
            mode="sweep"
            targets={10}
            mouseInteraction
            intro
            dpr={narrow ? 1.5 : undefined}
            paused={!myTurn}
            onFailure={() => setFailed(true)}
          />
        </RadarBoundary>
      ) : (
        <RadarFallback still={reduced} />
      )}
    </div>
  );
}
