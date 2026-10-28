"use client";

import { useEffect, useRef, useState } from "react";
import { LIVE_MIN_MS, nextDelay, type LiveResult } from "@/lib/live";

export type LiveStatus = "off" | "live" | "paused";

/**
 * Asks `check` every few seconds while `enabled` and the tab is visible (feature 10, live viewing). Fast after a change,
 * slower and slower while nothing happens, and slower after a failure (src/lib/live.ts). One question at a time: the next
 * wait only starts when the previous question has been answered. Hidden tab or a failing server = PAUSED; not enabled
 * (the owner, or the game is over) = off, and nothing is asked.
 */
export function useLiveGame(enabled: boolean, visible: boolean, check: () => Promise<LiveResult>): LiveStatus {
  const [failing, setFailing] = useState(false);
  const latest = useRef(check);
  useEffect(() => {
    latest.current = check;
  });

  useEffect(() => {
    if (!enabled || !visible) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = LIVE_MIN_MS;
    const tick = async () => {
      let result: LiveResult;
      try {
        result = await latest.current();
      } catch {
        result = "error";
      }
      if (stopped) return;
      setFailing(result === "error");
      delay = nextDelay(delay, result);
      timer = setTimeout(() => void tick(), delay);
    };
    timer = setTimeout(() => void tick(), delay);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, visible]);

  if (!enabled) return "off";
  return !visible || failing ? "paused" : "live";
}
