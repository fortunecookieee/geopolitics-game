"use client";

import { useSyncExternalStore } from "react";
import { SOFT_CLUB } from "@/lib/theme";

const MARKER = `[data-theme-marker="${SOFT_CLUB}"]`;

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/**
 * True while the page carries the soft-club marker (see ThemeMarker). The canvases cannot read CSS variables, so the
 * background Dither and the campaign card use this to pick their colour props. The server and the first paint say false
 * (they only draw after mount), then it follows the page.
 */
export function useSoftClub(): boolean {
  return useSyncExternalStore(subscribe, () => document.querySelector(MARKER) !== null, () => false);
}
