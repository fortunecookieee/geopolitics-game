// The globe's geometry (no canvas, no React): an orthographic projection, easing, the arc between two countries and the
// shape of the target ring's pulse. Pure functions, so they can be tested.

export const DEG = Math.PI / 180;

/** The point of the earth at the middle of the picture. */
export interface View {
  lon: number;
  lat: number;
}
export interface Projected {
  /** Right of the centre, in units of the globe's radius. */
  x: number;
  /** Above the centre, in units of the globe's radius. */
  y: number;
  /** How far in front of the globe's middle plane (1 = facing us, 0 = on the edge, negative = hidden behind). */
  z: number;
}

/** Orthographic projection of a latitude/longitude (degrees) for a view. Hidden points have z < 0. */
export function project(lat: number, lng: number, view: View): Projected {
  const phi = lat * DEG;
  const phi0 = view.lat * DEG;
  const d = (lng - view.lon) * DEG;
  return {
    x: Math.cos(phi) * Math.sin(d),
    y: Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(d),
    z: Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(d),
  };
}

/** Splits a line of [latitude, longitude] points into the runs that face us, as [x, y] in units of the radius (y up). The pen lifts where the earth turns away. */
export function visibleRuns(points: Iterable<[number, number]>, view: View): [number, number][][] {
  const runs: [number, number][][] = [];
  let run: [number, number][] | null = null;
  for (const [lat, lng] of points) {
    const p = project(lat, lng, view);
    if (p.z <= 0) {
      run = null;
      continue;
    }
    if (!run) {
      run = [];
      runs.push(run);
    }
    run.push([p.x, p.y]);
  }
  return runs;
}

/** The graticule: every `step` degrees (default 30) of longitude (pole to pole) and of latitude, up to `step` short of the poles. */
export function gridLines(step = 30): [number, number][][] {
  const lines: [number, number][][] = [];
  for (let lng = -180; lng < 180; lng += step) {
    const line: [number, number][] = [];
    for (let lat = -90; lat <= 90; lat += 5) line.push([lat, lng]);
    lines.push(line);
  }
  for (let lat = -(90 - step); lat <= 90 - step; lat += step) {
    const line: [number, number][] = [];
    for (let lng = -180; lng <= 180; lng += 5) line.push([lat, lng]);
    lines.push(line);
  }
  return lines;
}

/** A longitude brought into -180 to 180. */
export const normLon = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** The view that puts a country in the middle. The latitude is held to +-60 so the globe never stands on its head. */
export const centreOn = (lat: number, lng: number): View => ({ lon: normLon(lng), lat: Math.max(-60, Math.min(60, lat)) });

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/** Between two views along the shorter way round (the longitude never spins the long way). */
export function lerpView(a: View, b: View, t: number): View {
  return { lon: normLon(a.lon + normLon(b.lon - a.lon) * t), lat: a.lat + (b.lat - a.lat) * t };
}

/** The angle in degrees between two views (how far the globe has to turn). */
export function turnDegrees(a: View, b: View): number {
  const p = project(b.lat, b.lon, a);
  return Math.acos(Math.max(-1, Math.min(1, p.z))) / DEG;
}

/** Points along the great circle from one country to another: [latitude, longitude, lift], where lift (0 to `height`) raises the middle of the arc above the surface. */
export function arcPoints(a: [number, number], b: [number, number], steps: number, height: number): [number, number, number][] {
  const vec = ([lat, lng]: [number, number]): [number, number, number] => [Math.cos(lat * DEG) * Math.cos(lng * DEG), Math.cos(lat * DEG) * Math.sin(lng * DEG), Math.sin(lat * DEG)];
  const va = vec(a);
  const vb = vec(b);
  const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  const out: [number, number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [wa, wb] = omega < 1e-6 ? [1 - t, t] : [Math.sin((1 - t) * omega) / Math.sin(omega), Math.sin(t * omega) / Math.sin(omega)];
    const v = [wa * va[0] + wb * vb[0], wa * va[1] + wb * vb[1], wa * va[2] + wb * vb[2]];
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    out.push([Math.asin(v[2] / len) / DEG, Math.atan2(v[1], v[0]) / DEG, height * Math.sin(Math.PI * t)]);
  }
  return out;
}

// ---------------------------------------------------------------- the timings

/** The globe turns to the target in this long, eased. */
export const ROTATE_MS = 1300;
/** The neon ring pulses for this long ("a few seconds") and then holds as a steady ring while the attack is the subject. */
export const PULSE_MS = 4000;
export const PULSE_PERIOD_MS = 1000;
/** The arc draws itself from the attacker to the target in this long. */
export const ARC_MS = 700;
/** A conquest flashes the new owner's colour once, this long. */
export const CONQUEST_MS = 1200;
/** What was highlighted fades out in this long when the subject changes. */
export const FADE_MS = 400;
/** The idle drift: degrees of longitude per second (slow). */
export const DRIFT_DEG_PER_S = 3;

export interface Ring {
  /** How much bigger than the marker ring this one is, in marker-ring radii (0 = on it). */
  grow: number;
  alpha: number;
  /** Line width as a multiple of the normal one. */
  width: number;
}

/**
 * The target's neon ring `elapsed` ms after the globe has arrived. For the first PULSE_MS a ring expands from the marker once
 * a period and fades; after that only the steady ring is left. With reduced motion there is no pulse: a still ring, a
 * little thicker so it reads without movement.
 */
export function strikeRings(elapsed: number, reducedMotion: boolean): Ring[] {
  const steady: Ring = { grow: 0, alpha: reducedMotion ? 1 : elapsed < PULSE_MS ? 1 : 0.7, width: reducedMotion ? 1.6 : 1.2 };
  if (reducedMotion || elapsed < 0 || elapsed >= PULSE_MS) return [steady];
  const phase = (elapsed % PULSE_PERIOD_MS) / PULSE_PERIOD_MS;
  return [steady, { grow: 0.4 + 1.6 * phase, alpha: 1 - phase, width: 1 }];
}
