import { useId } from "react";

/**
 * DESIGN.md 9.7: the one glossy chrome accent. Landing and victory screens only (a test enforces this).
 * Plain SVG built from the silver and grey tokens (no WebGL, no animation, no blue-purple), decorative.
 */
export function ChromeOrb({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 120 120"
      className={["chrome-orb", className].filter(Boolean).join(" ")}
    >
      <defs>
        <radialGradient id={`${id}-body`} cx="36%" cy="30%" r="80%">
          <stop offset="0" style={{ stopColor: "var(--text)" }} />
          <stop offset="0.28" style={{ stopColor: "var(--silver)" }} />
          <stop offset="0.62" style={{ stopColor: "var(--line-strong)" }} />
          <stop offset="1" style={{ stopColor: "var(--surface-1)" }} />
        </radialGradient>
        <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--silver)", stopOpacity: 0 }} />
          <stop offset="1" style={{ stopColor: "var(--silver)", stopOpacity: 0.55 }} />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="56" fill={`url(#${id}-body)`} />
      <path d="M16 78 A50 50 0 0 0 104 78 A56 56 0 0 1 16 78 Z" fill={`url(#${id}-floor)`} />
      <ellipse cx="42" cy="32" rx="22" ry="11" transform="rotate(-28 42 32)" style={{ fill: "var(--text)", opacity: 0.8 }} />
      <circle cx="60" cy="60" r="55.5" fill="none" style={{ stroke: "var(--silver)", strokeOpacity: 0.7 }} />
    </svg>
  );
}
