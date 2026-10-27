"use client";

import { useId, useRef } from "react";
import { useParallax } from "./useParallax";

/**
 * DESIGN.md 9.7: large glossy glass bubbles with a fine dither texture, drifting and bobbing, with soft parallax.
 * Inline SVG (no WebGL, no images, no backdrop-filter). Decorative. Phones get 4 of the 7 (the rest are display:none).
 */
type Bubble = { size: number; left: string; top: string; depth: number; dur: number; delay: number; desktopOnly?: boolean };

const BUBBLES: Bubble[] = [
  { size: 340, left: "58%", top: "6%", depth: 22, dur: 24, delay: 0 },
  { size: 190, left: "84%", top: "52%", depth: 34, dur: 18, delay: -6 },
  { size: 120, left: "46%", top: "62%", depth: 46, dur: 15, delay: -3 },
  { size: 90, left: "4%", top: "74%", depth: 28, dur: 20, delay: -9 },
  { size: 230, left: "70%", top: "70%", depth: 16, dur: 28, delay: -12, desktopOnly: true },
  { size: 70, left: "40%", top: "8%", depth: 40, dur: 17, delay: -5, desktopOnly: true },
  { size: 150, left: "-2%", top: "30%", depth: 20, dur: 26, delay: -14, desktopOnly: true },
];

const stop = (offset: number, colour: string, opacity: number) => (
  <stop offset={offset} style={{ stopColor: colour, stopOpacity: opacity }} />
);

function BubbleDefs({ id }: { id: string }) {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" className="absolute">
      <defs>
        <radialGradient id={`${id}-body`} cx="0.4" cy="0.35" r="0.65">
          {stop(0, "var(--cloud)", 0.08)}
          {stop(0.7, "var(--sky-1)", 0.2)}
          {stop(0.93, "var(--cloud)", 0.5)}
          {stop(1, "var(--cloud)", 0.85)}
        </radialGradient>
        <radialGradient id={`${id}-under`} cx="0.62" cy="0.9" r="0.45">
          {stop(0, "var(--sky-3)", 0.5)}
          {stop(1, "var(--sky-3)", 0)}
        </radialGradient>
        {/* fine dither: a 3px dot grid, thicker towards the rim */}
        <pattern id={`${id}-dots`} width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.6" style={{ fill: "var(--cloud)" }} />
        </pattern>
        <radialGradient id={`${id}-fade`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.35" stopColor="black" />
          <stop offset="1" stopColor="white" />
        </radialGradient>
        <mask id={`${id}-mask`}>
          <circle cx="50" cy="50" r="48" fill={`url(#${id}-fade)`} />
        </mask>
      </defs>
    </svg>
  );
}

function BubbleShape({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className="block size-full">
      <circle cx="50" cy="50" r="48" fill={`url(#${id}-body)`} />
      <circle cx="50" cy="50" r="48" fill={`url(#${id}-under)`} />
      <circle cx="50" cy="50" r="48" fill={`url(#${id}-dots)`} mask={`url(#${id}-mask)`} opacity="0.55" />
      <path d="M22 38 A32 32 0 0 1 46 18" fill="none" strokeWidth="3.2" strokeLinecap="round" style={{ stroke: "var(--cloud)", strokeOpacity: 0.95 }} />
      <ellipse cx="30" cy="27" rx="5" ry="2.6" transform="rotate(-38 30 27)" style={{ fill: "var(--cloud)", opacity: 0.95 }} />
      <path d="M70 84 A34 34 0 0 0 86 62" fill="none" strokeWidth="2" strokeLinecap="round" style={{ stroke: "var(--cloud)", strokeOpacity: 0.6 }} />
      <circle cx="50" cy="50" r="47.6" fill="none" strokeWidth="0.9" style={{ stroke: "var(--glass-edge)" }} />
    </svg>
  );
}

export function GlassBubbles() {
  const id = useId().replace(/:/g, "");
  const ref = useRef<HTMLDivElement>(null);
  useParallax(ref);
  return (
    <div ref={ref} aria-hidden="true" data-testid="glass-bubbles" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <BubbleDefs id={id} />
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          data-testid="bubble"
          className={["y2k-bubble", b.desktopOnly ? "hidden md:block" : ""].join(" ")}
          style={{ left: b.left, top: b.top, width: `min(${b.size}px, ${Math.round(b.size / 3.6)}vw + ${Math.round(b.size * 0.4)}px)`, aspectRatio: "1", "--depth": b.depth } as React.CSSProperties}
        >
          <span className="y2k-drift" style={{ "--dur": `${b.dur}s`, "--delay": `${b.delay}s` } as React.CSSProperties}>
            <BubbleShape id={id} />
          </span>
        </span>
      ))}
    </div>
  );
}
