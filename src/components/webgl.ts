"use client";

import { useSyncExternalStore } from "react";

/** Small helpers the heavy WebGL backgrounds share (DESIGN.md section 6 and 9.7). */

const REDUCED = "(prefers-reduced-motion: reduce)";
const NARROW = "(max-width: 767px)";
const BELOW_COMPUTER = "(max-width: 699px)";
const FINE = "(hover: hover) and (pointer: fine)";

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

/**
 * True while the boot screen is on (data-boot on <html>, src/lib/bootGate.ts): the heavy canvases wait until it has ended.
 * The server and the first paint say false (the canvases are not drawn then anyway), so nothing can mismatch.
 */
const subscribeBoot = (onChange: () => void): (() => void) => {
  if (typeof MutationObserver === "undefined") return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-boot"] });
  return () => observer.disconnect();
};
export function useBootPending(): boolean {
  return useSyncExternalStore(subscribeBoot, () => document.documentElement.hasAttribute("data-boot"), () => false);
}

/** True on phone-width screens, where canvases cap their pixel ratio at 1.5 (DESIGN.md 9.7 phone performance). */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribe(NARROW), () => window.matchMedia?.(NARROW).matches ?? false, () => false);
}

/** True below 700px, where the commentary is a plain panel; from 700px it is the retro computer and must not be folded away. */
export function useBelowComputer(): boolean {
  return useSyncExternalStore(subscribe(BELOW_COMPUTER), () => window.matchMedia?.(BELOW_COMPUTER).matches ?? false, () => false);
}

/**
 * Whether this browser can create a WebGL2 context. Checked once per page and cached: each check creates a throwaway
 * context, and iOS Safari allows only a few live contexts per page, so the probe is released straight away (it is its
 * own canvas, never shown) instead of lingering until garbage collection.
 */
let webgl2: boolean | null = null;
/** True with a mouse or trackpad (not on touch screens). Server and first paint say false. */
export function useFinePointer(): boolean {
  return useSyncExternalStore(subscribe(FINE), () => window.matchMedia?.(FINE).matches ?? false, () => false);
}

export function hasWebGL2(): boolean {
  if (webgl2 !== null) return webgl2;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    webgl2 = !!gl && !(gl.isContextLost?.() ?? false);
    gl?.getExtension?.("WEBGL_lose_context")?.loseContext?.();
  } catch {
    webgl2 = false;
  }
  return webgl2;
}
/** Tests reset the cached answer. */
export function resetWebGL2CheckForTests(): void {
  webgl2 = null;
}
