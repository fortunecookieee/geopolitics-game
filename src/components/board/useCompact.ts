"use client";

import { useSyncExternalStore } from "react";

/** The board's one-column layout (below 1024px: phones and tablets), where COMMAND is a bar fixed to the bottom of the screen. */
export const COMPACT_QUERY = "(max-width: 1023px)";

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia?.(COMPACT_QUERY);
  mq?.addEventListener?.("change", cb);
  return () => mq?.removeEventListener?.("change", cb);
};

export function useCompact(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(COMPACT_QUERY).matches ?? false, () => false);
}
