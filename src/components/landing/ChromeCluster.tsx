import { useId } from "react";

/**
 * DESIGN.md 9.7: the large chrome blob cluster in the landing hero. Gloss zone only (a test enforces this).
 * Plain SVG built from the --y2k-* and silver tokens (no WebGL, no image), decorative. The spheres share two gradients
 * that are sized to each shape, so one pair of definitions lights every orb the same way.
 */
const stop = (offset: number, colour: string, opacity = 1) => (
  <stop key={offset} offset={offset} style={{ stopColor: colour, stopOpacity: opacity }} />
);

function Sphere({ id, cx, cy, r }: { id: string; cx: number; cy: number; r: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-body)`} />
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-under)`} />
      <ellipse
        cx={cx - r * 0.3}
        cy={cy - r * 0.5}
        rx={r * 0.42}
        ry={r * 0.2}
        transform={`rotate(-30 ${cx - r * 0.3} ${cy - r * 0.5})`}
        style={{ fill: "var(--y2k-white)", opacity: 0.85 }}
      />
      <circle cx={cx} cy={cy} r={r - 0.5} fill="none" style={{ stroke: "var(--y2k-white)", strokeOpacity: 0.55 }} />
    </g>
  );
}

export function ChromeCluster({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 520 440"
      className={["y2k-chrome-glow y2k-float", className].filter(Boolean).join(" ")}
    >
      <defs>
        <radialGradient id={`${id}-body`} cx="0.34" cy="0.28" r="0.85">
          {stop(0, "var(--y2k-white)")}
          {stop(0.22, "var(--y2k-ice)")}
          {stop(0.5, "var(--y2k-steel)")}
          {stop(0.78, "var(--line-strong)")}
          {stop(1, "var(--surface-1)")}
        </radialGradient>
        <radialGradient id={`${id}-under`} cx="0.6" cy="1" r="0.62">
          {stop(0, "var(--y2k-ice)", 0.75)}
          {stop(1, "var(--y2k-ice)", 0)}
        </radialGradient>
        <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1">
          {stop(0, "var(--y2k-white)")}
          {stop(0.45, "var(--y2k-steel)")}
          {stop(0.7, "var(--y2k-silver)")}
          {stop(1, "var(--line-strong)")}
        </linearGradient>
        {/* the lower half of the ring, in the ring's own tilted frame, so it passes in front of the orb */}
        <clipPath id={`${id}-front`}>
          <rect x="0" y="200" width="520" height="240" transform="rotate(-16 290 200)" />
        </clipPath>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="0.8" y2="1">
          {stop(0, "var(--y2k-white)", 0.75)}
          {stop(0.5, "var(--y2k-ice)", 0.35)}
          {stop(1, "var(--y2k-steel)", 0.5)}
        </linearGradient>
      </defs>

      {/* ring, back half then the orb, then the front half over the orb */}
      <ellipse cx="290" cy="200" rx="215" ry="58" transform="rotate(-16 290 200)" fill="none" stroke={`url(#${id}-ring)`} strokeWidth="13" />
      <Sphere id={id} cx={290} cy={190} r={132} />
      <ellipse
        cx="290"
        cy="200"
        rx="215"
        ry="58"
        transform="rotate(-16 290 200)"
        fill="none"
        stroke={`url(#${id}-ring)`}
        strokeWidth="13"
        clipPath={`url(#${id}-front)`}
      />

      {/* translucent glass blob, lower left */}
      <path
        d="M70 330c-30-34-8-86 36-92 30-4 46 14 72 10 34-6 62 16 56 52-6 36-40 40-70 46-34 8-72 18-94-16z"
        fill={`url(#${id}-glass)`}
        style={{ stroke: "var(--y2k-white)", strokeOpacity: 0.7 }}
        strokeWidth="1.5"
      />
      <ellipse cx="124" cy="270" rx="34" ry="11" transform="rotate(-18 124 270)" style={{ fill: "var(--y2k-white)", opacity: 0.8 }} />

      {/* satellites */}
      <Sphere id={id} cx={96} cy={112} r={46} />
      <Sphere id={id} cx={438} cy={356} r={34} />
      <Sphere id={id} cx={196} cy={392} r={20} />
      <Sphere id={id} cx={470} cy={86} r={14} />
    </svg>
  );
}
