"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import GradientASCII from "@/components/GradientASCII";
import { useCanvasTurn } from "@/components/useCanvasTurn";

/**
 * The only way pages use the React Bits Gradient ASCII background (DESIGN.md section 6): landing page and
 * victory/defeat screen only, never behind the board, forms or the log.
 *
 * What the React Bits file already does (read in full before use): it stops its animation loop when the tab is hidden
 * (`visibilitychange`) and when scrolled off screen (IntersectionObserver), and draws a single still frame when the
 * user prefers reduced motion. What it does NOT do: it reads that preference once, when it mounts. So this wrapper
 * re-mounts it (`key`) when the preference changes. If WebGL2 is missing it draws nothing, and the page keeps its flat
 * `--bg` colour behind it (static fallback).
 *
 * Colours are passed as hex because the component draws on a canvas and cannot read CSS variables. The props are the
 * owner's own (DESIGN.md 9.7), exactly as given; a test keeps them equal to DESIGN.md. On the near-black page the
 * glyphs draw as additive light; without WebGL2 nothing is drawn and the dark page shows.
 */
export const BACKDROP_COLORS = ["#5fae8a", "#eafff2", "#8fe8b4", "#8fa89a"] as const;

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  const list = window.matchMedia?.(QUERY);
  list?.addEventListener?.("change", onChange);
  return () => list?.removeEventListener?.("change", onChange);
}

/** True while the user asks for reduced motion. Server and first paint say false. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(QUERY).matches ?? false,
    () => false,
  );
}

export function hasWebGL2(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

const NARROW = "(max-width: 767px)";
function subscribeNarrow(onChange: () => void): () => void {
  const list = window.matchMedia?.(NARROW);
  list?.addEventListener?.("change", onChange);
  return () => list?.removeEventListener?.("change", onChange);
}
/** True on phone-width screens, where canvases cap their pixel ratio (DESIGN.md 9.7 phone performance). */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia?.(NARROW).matches ?? false, () => false);
}

export function GradientBackdrop({ className }: { className?: string }) {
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
      data-testid="gradient-backdrop"
      data-motion={reduced ? "still" : "animated"}
      className={["pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-bg", className].filter(Boolean).join(" ")}
    >
      {supported ? (
        <GradientASCII
          key={reduced ? "still" : "animated"}
          colors={[...BACKDROP_COLORS]}
          shape="horizon"
          characters=" =+xX0S8#@"
          cellSize={18}
          density={0.8}
          glyphOpacity={0.85}
          glow={0.2}
          depthOfField={0}
          flicker={0.2}
          softness={0.5}
          scale={1}
          flow={0.5}
          speed={1}
          gradientOpacity={0.9}
          grain={0.08}
          variation={0}
          mouseInteraction
          scrambleRadius={0.1}
          clickEffect="wave"
          intro={!reduced}
          lightMode={false}
          dpr={narrow ? 1.5 : undefined}
          paused={!reduced && !myTurn}
        />
      ) : null}
    </div>
  );
}
