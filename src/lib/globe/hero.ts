// The landing hero's globe (no React): the same orthographic maths as the game globe, drawn bigger and glowing, turning slowly.
// Plain module so the canvas colours can be hex (components may not hold them).
import { GLOBE_GREENS, SPHERE } from "./colors";
import type { Land } from "./land";
import { gridLines, visibleRuns, type View } from "./math";

/** The canvas is drawn on a square of this many units whatever its pixel size. */
export const HERO_BASE = 560;
export const HERO_RADIUS = 0.42;
/** One full turn, in ms (slow on purpose). */
export const HERO_TURN_MS = 90000;
export const HERO_TILT = 18;
/** The picture the server renders and reduced motion keeps: turned to Africa and Europe. */
export const HERO_STILL: View = { lon: 20, lat: HERO_TILT };

const GRID = gridLines();

/** The view for a moment in time (a steady turn east to west). */
export function heroView(ms: number): View {
  return { lon: HERO_STILL.lon + ((ms % HERO_TURN_MS) / HERO_TURN_MS) * 360, lat: HERO_TILT };
}

/** The still picture's path data for the graticule (shared by the server SVG and the tests). */
export function heroGridPath(view: View): string {
  const c = HERO_BASE / 2;
  const r = HERO_BASE * HERO_RADIUS;
  return GRID.flatMap((line) => visibleRuns(line, view))
    .map((run) => run.map(([x, y], i) => `${i ? "L" : "M"}${(c + r * x).toFixed(1)} ${(c - r * y).toFixed(1)}`).join(""))
    .join("");
}

function trace(ctx: CanvasRenderingContext2D, points: Iterable<[number, number]>, view: View, c: number, r: number) {
  for (const run of visibleRuns(points, view)) {
    run.forEach(([x, y], i) => {
      if (i) ctx.lineTo(c + r * x, c - r * y);
      else ctx.moveTo(c + r * x, c - r * y);
    });
  }
}

/** Draws one frame. `size` is the canvas size in CSS pixels (the caller has already scaled the context for the pixel ratio). */
export function drawHeroGlobe(ctx: CanvasRenderingContext2D, size: number, view: View, land: Land | null) {
  const s = size / HERO_BASE;
  const c = size / 2;
  const r = size * HERO_RADIUS;
  ctx.clearRect(0, 0, size, size);

  const body = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.1, c, c, r);
  body.addColorStop(0, SPHERE.core);
  body.addColorStop(1, SPHERE.edge);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = GLOBE_GREENS.meridian;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = 1 * s;
  ctx.beginPath();
  for (const line of GRID) trace(ctx, line, view, c, r);
  ctx.stroke();

  if (land) {
    const u = land.unit;
    ctx.strokeStyle = GLOBE_GREENS.outline;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    for (const ring of land.rings) {
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < ring.length; i += 2) pts.push([ring[i + 1] * u, ring[i] * u]);
      trace(ctx, pts, view, c, r);
    }
    ctx.stroke();
  }

  // the rim, with a soft glow
  ctx.globalAlpha = 1;
  ctx.strokeStyle = GLOBE_GREENS.outline;
  ctx.lineWidth = 2.2 * s;
  ctx.shadowColor = GLOBE_GREENS.outline;
  ctx.shadowBlur = 18 * s;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
}
