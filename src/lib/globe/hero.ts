// The landing hero's globe (no React): a dot-matrix picture of the earth in the interface green. Square dots on a fixed grid across
// the disc; each dot looks up whether its spot on the earth is land (bright) or ocean (dim) in a small land mask built once from the
// faint outlines. The maths is the game globe's orthographic projection, run backwards (screen to latitude/longitude). Plain module so
// the canvas colours can be hex (components may not hold them).
import { PIXEL_GREEN } from "./colors";
import type { Land } from "./land";
import { DEG, normLon, type View } from "./math";

/** The canvas is drawn on a square of this many units whatever its pixel size. */
export const HERO_BASE = 560;
export const HERO_RADIUS = 0.42;
/** Dots across the diameter of the globe. */
export const HERO_DOTS = 44;
/** One full turn, in ms (slow on purpose). */
export const HERO_TURN_MS = 90000;
export const HERO_TILT = 18;
/** The picture the server renders and reduced motion keeps: turned to Africa and Europe. */
export const HERO_STILL: View = { lon: 20, lat: HERO_TILT };
/** Land mask size: one cell per degree on the equator (360 x 180). */
export const MASK_W = 360;
export const MASK_H = 180;
const OCEAN_ALPHA = 0.2;

/** The view for a moment in time (a steady turn east to west). */
export function heroView(ms: number): View {
  return { lon: HERO_STILL.lon + ((ms % HERO_TURN_MS) / HERO_TURN_MS) * 360, lat: HERO_TILT };
}

/** Screen position (x right, y up, in units of the globe's radius) back to latitude and longitude in degrees; null off the disc. */
export function unproject(x: number, y: number, view: View): { lat: number; lng: number } | null {
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2);
  const phi0 = view.lat * DEG;
  const sinPhi = y * Math.cos(phi0) + z * Math.sin(phi0);
  const d = Math.atan2(x, z * Math.cos(phi0) - y * Math.sin(phi0));
  return { lat: Math.asin(Math.max(-1, Math.min(1, sinPhi))) / DEG, lng: normLon(view.lon + d / DEG) };
}

/**
 * One land ring as a polygon that can be filled on a flat longitude/latitude sheet: longitudes are unwrapped so the ring does not jump
 * across the date line, and a ring that goes all the way round (Antarctica) is closed along the pole. Returned in degrees.
 */
export function unwrapRing(ring: number[], unit: number): [number, number][] {
  const pts: [number, number][] = [];
  let offset = 0;
  let prev: number | null = null;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    let lng = ring[i] * unit;
    const lat = ring[i + 1] * unit;
    if (prev !== null) {
      if (lng + offset - prev > 180) offset -= 360;
      else if (lng + offset - prev < -180) offset += 360;
    }
    lng += offset;
    prev = lng;
    pts.push([lng, lat]);
  }
  if (pts.length > 2) {
    const turn = pts[pts.length - 1][0] - pts[0][0];
    if (Math.abs(turn) > 180) {
      const pole = pts.reduce((a, p) => a + p[1], 0) / pts.length < 0 ? -90 : 90;
      pts.push([pts[pts.length - 1][0], pole], [pts[0][0], pole]);
    }
  }
  return pts;
}

/** Fills the land rings onto a flat longitude/latitude sheet of `w` x `h` pixels (north at the top), white on whatever is there. */
export function fillLand(ctx: CanvasRenderingContext2D, land: Land, w: number, h: number) {
  ctx.fillStyle = "#fff";
  for (const ring of land.rings) {
    const pts = unwrapRing(ring, land.unit);
    if (pts.length < 3) continue;
    for (const shift of [-360, 0, 360]) {
      ctx.beginPath();
      pts.forEach(([lng, lat], i) => {
        const px = ((lng + shift + 180) / 360) * w;
        const py = ((90 - lat) / 180) * h;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** Builds the land mask (1 = land) by filling the rings on a hidden canvas once. Returns null when a canvas cannot be used. */
export function buildLandMask(land: Land): Uint8Array | null {
  try {
    const sheet = document.createElement("canvas");
    sheet.width = MASK_W;
    sheet.height = MASK_H;
    const ctx = sheet.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    fillLand(ctx, land, MASK_W, MASK_H);
    const data = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
    const mask = new Uint8Array(MASK_W * MASK_H);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 127 ? 1 : 0;
    return mask;
  } catch {
    return null;
  }
}

/** Is this spot land? */
export function isLand(mask: Uint8Array, lat: number, lng: number): boolean {
  const col = Math.min(MASK_W - 1, Math.max(0, Math.floor(((normLon(lng) + 180) / 360) * MASK_W)));
  const row = Math.min(MASK_H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * MASK_H)));
  return mask[row * MASK_W + col] === 1;
}

/** Centres of the dots inside the disc, in units of the radius (a fixed grid, the same for every frame and for the server's picture). */
export function dotGrid(): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = [];
  const step = 2 / HERO_DOTS;
  for (let row = 0; row < HERO_DOTS; row++) {
    for (let col = 0; col < HERO_DOTS; col++) {
      const x = -1 + (col + 0.5) * step;
      const y = 1 - (row + 0.5) * step;
      if (x * x + y * y <= 0.97) cells.push({ x, y });
    }
  }
  return cells;
}
const GRID = dotGrid();

/** Draws one frame. `size` is the canvas size in CSS pixels (the caller has already scaled the context for the pixel ratio). */
export function drawHeroGlobe(ctx: CanvasRenderingContext2D, size: number, view: View, mask: Uint8Array | null) {
  const c = size / 2;
  const r = size * HERO_RADIUS;
  const cell = (2 * r) / HERO_DOTS;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = PIXEL_GREEN;
  for (const { x, y } of GRID) {
    const at = unproject(x, y, view);
    if (!at) continue;
    const land = mask ? isLand(mask, at.lat, at.lng) : false;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const dot = cell * (land ? 0.82 : 0.56) * (0.55 + 0.45 * z); // dots shrink toward the edge, so the disc reads as round
    ctx.globalAlpha = land ? 0.55 + 0.45 * z : OCEAN_ALPHA * (0.5 + 0.5 * z);
    ctx.fillRect(Math.round(c + x * r - dot / 2), Math.round(c - y * r - dot / 2), Math.ceil(dot), Math.ceil(dot));
  }
  ctx.globalAlpha = 1;
}
