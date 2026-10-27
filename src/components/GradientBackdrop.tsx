"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import GradientASCII from "@/components/GradientASCII";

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
 * Colours are passed as hex because the component draws on a canvas and cannot read CSS variables. They are the
 * DESIGN.md `--ice`, `--y2k-ice` and `--y2k-silver` values (a test keeps them equal): a quiet icy blue, no lime, at low
 * opacity and density so text on top passes AA.
 */
export const BACKDROP_COLORS = ["#8fd3ff", "#bfe4ff", "#dce3ec"] as const;
/** Punctuation only, no digits or letters (DESIGN.md 9.7). */
const QUIET_CHARACTERS = " .:-+";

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

function hasWebGL2(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

export function GradientBackdrop({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    // Checked after mount so the server and the first browser paint agree.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(hasWebGL2());
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="gradient-backdrop"
      data-motion={reduced ? "still" : "animated"}
      className={["pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-bg", className].filter(Boolean).join(" ")}
    >
      {supported ? (
        <GradientASCII
          key={reduced ? "still" : "animated"}
          colors={[...BACKDROP_COLORS]}
          characters={QUIET_CHARACTERS}
          density={0.25}
          gradientOpacity={0.2}
          glyphOpacity={0.12}
          mouseInteraction={false}
          clickEffect="none"
          intro={!reduced}
        />
      ) : null}
    </div>
  );
}
