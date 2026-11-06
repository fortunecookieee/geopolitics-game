"use client";

import { useEffect, useState } from "react";
import { usePrefersReducedMotion } from "@/components/webgl";

/** Pip positions on a 3 x 3 grid (column, row) for each face, in pixel style. */
const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};

/** A die face is 1 to 6; anything else is shown as a blank die (the number is read from the server, never made up here). */
export const isFace = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 6;

/** The pip squares of a face as `[x, y]` in a 24 x 24 box (each pip is a 4 x 4 square). */
export function pipsOf(face: number): [number, number][] {
  return (PIPS[face] ?? []).map(([c, r]) => [4 + c * 6, 4 + r * 6]);
}

/**
 * A pixel-style die (DESIGN.md 9.35): a dark body with cut corners, near-white square pips, and a coloured edge: green for the attacker,
 * muted grey for the defender. Purely a picture of the value it is given.
 */
export function DiceFace({ value, role, className = "size-9" }: { value: number; role: "attacker" | "defender"; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden="true" focusable="false" className={className} data-face={isFace(value) ? value : undefined} data-role={role}>
      <polygon points="3,1 21,1 23,3 23,21 21,23 3,23 1,21 1,3" className={`fill-surface-3 ${role === "attacker" ? "stroke-phosphor" : "stroke-muted-foreground"}`} strokeWidth="1.5" />
      {pipsOf(value).map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" className="fill-text" />
      ))}
    </svg>
  );
}

/** How long a new roll tumbles, in steps and milliseconds (about half a second). */
export const TUMBLE_STEPS = 7;
export const TUMBLE_STEP_MS = 70;
export const TUMBLE_MS = TUMBLE_STEPS * TUMBLE_STEP_MS;

/**
 * The face to draw at a step of the tumble. It cycles through the faces in a fixed order (nothing random) and from `TUMBLE_STEPS` on it is
 * exactly `value`, the number the server returned. A step of null means "not tumbling".
 */
export function tumbleFace(value: number, step: number | null): number {
  if (step === null || step >= TUMBLE_STEPS || !isFace(value)) return value;
  return ((value + step * 5) % 6) + 1; // a fixed walk round the six faces, five on at each step
}

/**
 * One die in the Battle panel. While `tumble` is true (the panel says this roll arrived after it was first shown) it cycles faces for about
 * 500 ms, then calls `onSettled` and shows `value`, the number the server returned. A die shown for the first time (a page load, a
 * finished battle) is settled at once, and under reduced motion it is always settled. The client never rolls or chooses a value: the real
 * number is also in the page as text for screen readers the whole time.
 */
export function Die({ value, role, tumble = false, onSettled }: { value: number; role: "attacker" | "defender"; tumble?: boolean; onSettled?: () => void }) {
  const reduced = usePrefersReducedMotion();
  const [step, setStep] = useState(0);
  const tumbling = tumble && !reduced && step < TUMBLE_STEPS; // a Die that has finished stays settled (the Battle panel starts a new one for the next roll)

  useEffect(() => {
    if (!tumbling) return undefined;
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      if (n >= TUMBLE_STEPS) {
        window.clearInterval(id);
        setStep(TUMBLE_STEPS);
        onSettled?.();
      } else setStep(n);
    }, TUMBLE_STEP_MS);
    return () => window.clearInterval(id);
  }, [tumbling, onSettled]);

  return (
    <span className="inline-flex" data-die={role} data-tumbling={tumbling ? "true" : undefined}>
      <DiceFace value={tumbleFace(value, tumbling ? step : null)} role={role} />
      <span className="sr-only">{value}</span>
    </span>
  );
}
