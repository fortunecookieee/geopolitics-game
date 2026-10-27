"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * The one-heavy-animation-at-a-time rule (DESIGN.md 6 and 9.7). Each continuously animated canvas registers its element
 * here with a priority and is told whether it has the turn; the others yield (the radar's background slows to 15 frames a
 * second rather than stopping, so it never looks frozen).
 *
 * The winner is the canvas with the highest priority that is on screen at all (ties: the larger visible area, then the
 * first registered). "On screen" is IntersectionObserver's isIntersecting, which flips exactly when the element enters
 * or leaves, so it is never stale. (An earlier version compared visible areas, which the observer only reports at a few
 * thresholds: the stale numbers could keep the radar paused while it was on screen.)
 *
 * Today: the radar (2) beats the background (1), so the background slows while the radar is on screen and speeds up when
 * it leaves. Without IntersectionObserver (old browsers, tests) everything counts as on screen.
 */
export const CANVAS_PRIORITY = { hero: 1, radar: 2 } as const;

type Entry = { id: symbol; priority: number; onScreen: boolean; area: number; order: number; notify: () => void };
let entries: Entry[] = [];
let counter = 0;

function better(a: Entry, b: Entry): boolean {
  if (a.priority !== b.priority) return a.priority > b.priority;
  if (a.area !== b.area) return a.area > b.area;
  return a.order < b.order;
}

function winner(): symbol | null {
  let best: Entry | null = null;
  for (const e of entries) {
    if (!e.onScreen) continue;
    if (!best || better(e, best)) best = e;
  }
  return best ? best.id : null;
}

function notifyAll() {
  for (const e of entries) e.notify();
}

function leave(id: symbol) {
  entries = entries.filter((e) => e.id !== id);
  notifyAll();
}

export function useCanvasTurn(ref: RefObject<HTMLElement | null>, enabled = true, priority = 0): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return undefined;
    const id = Symbol("canvas");
    const entry: Entry = { id, priority, onScreen: false, area: 0, order: counter++, notify: () => setActive(winner() === id) };
    entries = [...entries, entry];
    if (typeof IntersectionObserver === "undefined") {
      entry.onScreen = true;
      entry.area = 1;
      notifyAll();
      return () => leave(id);
    }
    const observer = new IntersectionObserver(
      (list) => {
        const last = list[list.length - 1];
        entry.onScreen = last.isIntersecting;
        entry.area = last.isIntersecting ? last.intersectionRect.width * last.intersectionRect.height : 0;
        notifyAll();
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      leave(id);
    };
  }, [ref, enabled, priority]);

  return enabled ? active : false;
}
