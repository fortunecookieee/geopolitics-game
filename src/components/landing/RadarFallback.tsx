/**
 * The radar drawn without WebGL (DESIGN.md 9.7): rings, a crosshair, ticks round the edge and one sweep line, in the
 * page's grey and green. Shown whenever the WebGL radar cannot draw (no WebGL2, a shader Safari will not compile, a lost
 * context) and under reduced motion. When motion is allowed the sweep turns gently in CSS (`radar-sweep` in
 * globals.css: transform only, 6 seconds a turn, paused off screen and when the tab is hidden); under reduced motion it
 * stands still.
 */
const RINGS = [18, 36, 54, 72, 90];

/**
 * Tick end points, kept to 2 decimals. The server (Node) and the browser compute Math.sin and Math.cos slightly
 * differently in the last digits, which made the server HTML and the browser render disagree (a hydration mismatch);
 * values cut to 2 decimals are identical on both.
 */
const round = (n: number) => Math.round(n * 100) / 100;
const TICKS = Array.from({ length: 72 }, (_, i) => {
  const deg = i * 5;
  const a = (deg * Math.PI) / 180;
  const inner = deg % 30 === 0 ? 84 : 87;
  return {
    deg,
    x1: round(100 + Math.sin(a) * inner),
    y1: round(100 - Math.cos(a) * inner),
    x2: round(100 + Math.sin(a) * 90),
    y2: round(100 - Math.cos(a) * 90),
  };
});

export function RadarFallback({ still }: { still: boolean }) {
  return (
    <div data-testid="radar-fallback" data-still={still ? "" : undefined} className="absolute inset-0">
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden="true" focusable="false">
        <g fill="none" style={{ stroke: "var(--line-strong)" }} strokeWidth="0.6">
          {RINGS.map((r) => (
            <circle key={r} cx="100" cy="100" r={r} />
          ))}
          <line x1="6" y1="100" x2="194" y2="100" />
          <line x1="100" y1="6" x2="100" y2="194" />
        </g>
        <g style={{ stroke: "var(--muted)" }} strokeWidth="0.5">
          {TICKS.map((t) => (
            <line key={t.deg} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
          ))}
        </g>
        <circle cx="100" cy="100" r="1.6" style={{ fill: "var(--phosphor)" }} />
      </svg>
      <div className={still ? "absolute inset-0" : "radar-sweep absolute inset-0"}>
        <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden="true" focusable="false">
          <path d="M100 100 L100 10 A90 90 0 0 1 163.6 36.4 Z" style={{ fill: "var(--phosphor)", fillOpacity: 0.1 }} />
          <line x1="100" y1="100" x2="163.6" y2="36.4" style={{ stroke: "var(--phosphor)" }} strokeWidth="1" />
        </svg>
      </div>
    </div>
  );
}
