"use client";

import { useSyncExternalStore } from "react";

/** Small helpers the heavy WebGL backgrounds share (DESIGN.md section 6 and 9.7). */

const REDUCED = "(prefers-reduced-motion: reduce)";
const NARROW = "(max-width: 767px)";

function subscribe(query: string) {
  return (onChange: () => void): () => void => {
    const list = window.matchMedia?.(query);
    list?.addEventListener?.("change", onChange);
    return () => list?.removeEventListener?.("change", onChange);
  };
}

/** True while the user asks for reduced motion. Server and first paint say false. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe(REDUCED), () => window.matchMedia?.(REDUCED).matches ?? false, () => false);
}

/** True on phone-width screens, where canvases cap their pixel ratio at 1.5 (DESIGN.md 9.7 phone performance). */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribe(NARROW), () => window.matchMedia?.(NARROW).matches ?? false, () => false);
}

export function hasWebGL2(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}
