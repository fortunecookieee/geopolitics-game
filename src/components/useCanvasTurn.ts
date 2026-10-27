"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * The one-WebGL-canvas-at-a-time rule (DESIGN.md 9.7). Each animated canvas registers its element here and is told
 * whether it is the one that may animate: the one with the most area on screen wins, the others hold a still frame.
 * Ties go to whoever registered first. Without IntersectionObserver (old browsers, tests) the first registered wins.
 */
type Entry = { id: symbol; area: number; order: number; notify: () => void };
let entries: Entry[] = [];
let counter = 0;

function winner(): symbol | null {
  let best: Entry | null = null;
  for (const e of entries) {
    if (e.area <= 0) continue;
    if (!best || e.area > best.area || (e.area === best.area && e.order < best.order)) best = e;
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

export function useCanvasTurn(ref: RefObject<HTMLElement | null>, enabled = true): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return undefined;
    const id = Symbol("canvas");
    const entry: Entry = { id, area: 0, order: counter++, notify: () => setActive(winner() === id) };
    entries = [...entries, entry];
    if (typeof IntersectionObserver === "undefined") {
      entry.area = 1;
      notifyAll();
      return () => leave(id);
    }
    const observer = new IntersectionObserver(
      (list) => {
        const last = list[list.length - 1];
        entry.area = last.isIntersecting ? last.intersectionRect.width * last.intersectionRect.height : 0;
        notifyAll();
      },
      { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      leave(id);
    };
  }, [ref, enabled]);

  return enabled ? active : false;
}
