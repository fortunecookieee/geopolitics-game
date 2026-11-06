"use client";

import { useSyncExternalStore } from "react";

/** Where the choice is remembered in this browser (only a per-viewer convenience; the game never depends on it). */
export const FEED_COLLAPSED_KEY = "geodominion:feed-collapsed:v1";

let listeners: (() => void)[] = [];
let memory = false; // used when localStorage is blocked, so the toggle still works for this visit

function read(): boolean {
  try {
    const stored = window.localStorage.getItem(FEED_COLLAPSED_KEY);
    return stored === null ? memory : stored === "1";
  } catch {
    return memory;
  }
}

function write(value: boolean) {
  memory = value;
  try {
    window.localStorage.setItem(FEED_COLLAPSED_KEY, value ? "1" : "0");
  } catch {
    // blocked or full: the choice lasts until the page is closed
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.push(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners = listeners.filter((x) => x !== fn);
    window.removeEventListener("storage", fn);
  };
}

/** Is the event feed collapsed to its slim bar? Expanded on the server and on first paint; the saved choice is read after hydration. */
export function useFeedCollapsed(): [boolean, (value: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  return [collapsed, write];
}

export function resetFeedCollapsedForTests() {
  memory = false;
  listeners = [];
}
