// One-off script (run by hand, not part of the app): builds the two small data files the game globe draws from, using the
// `world-countries` dataset (ODbL, see data/README.md):
//   src/lib/globe/land.json    faint land outlines: every country's border rings, simplified and rounded to 0.1 degree
//   src/lib/globe/coords.json  one [latitude, longitude] per country code (the dataset's own `latlng`, a point inside the country)
//   npm run build-globe-data
import { readFileSync, writeFileSync } from "node:fs";
import countries from "world-countries";

const TOLERANCE = 0.45; // degrees: corners closer than this to a straight line are dropped
const MIN_EXTENT = 1.2; // degrees: rings smaller than this in both directions are left out (the markers show tiny places)

type Ring = [number, number][]; // [lng, lat]

/** Douglas-Peucker: keeps the points that bend the line by more than the tolerance. A closed ring (first point = last point) is split at its farthest point first, so both halves are open lines. */
function simplify(points: Ring, tol: number): Ring {
  if (points.length <= 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) {
    let m = 1;
    let best = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = Math.hypot(points[i][0] - first[0], points[i][1] - first[1]);
      if (d > best) {
        best = d;
        m = i;
      }
    }
    const a = simplify(points.slice(0, m + 1), tol);
    return [...a, ...simplify(points.slice(m), tol).slice(1)];
  }
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-9;
    let far = -1;
    let max = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (points[i][0] - ax) - dx * (points[i][1] - ay)) / len;
      if (d > max) {
        max = d;
        far = i;
      }
    }
    if (far >= 0 && max > tol) {
      keep[far] = true;
      stack.push([a, far], [far, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const rings: number[][] = [];
for (const c of countries) {
  const file = new URL(`../node_modules/world-countries/data/${c.cca3.toLowerCase()}.geo.json`, import.meta.url);
  const geo = JSON.parse(readFileSync(file, "utf8")) as { features: { geometry?: { type: string; coordinates: unknown } }[] };
  for (const f of geo.features) {
    if (!f.geometry) continue; // the dataset has no outline for a few places (Kosovo); they still get their coordinates
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates as Ring[]] : f.geometry.type === "MultiPolygon" ? (f.geometry.coordinates as Ring[][]) : [];
    for (const poly of polys) {
      const outer = poly[0]; // holes (lakes) are not drawn
      if (!outer || outer.length < 4) continue;
      const lngs = outer.map((p) => p[0]);
      const lats = outer.map((p) => p[1]);
      if (Math.max(...lngs) - Math.min(...lngs) < MIN_EXTENT && Math.max(...lats) - Math.min(...lats) < MIN_EXTENT) continue;
      const small = simplify(outer, TOLERANCE);
      if (small.length < 4) continue;
      rings.push(small.flatMap(([lng, lat]) => [Math.round(lng * 10), Math.round(lat * 10)]));
    }
  }
}

const coords: Record<string, [number, number]> = {};
for (const c of countries) {
  if (!Array.isArray(c.latlng) || c.latlng.length < 2) throw new Error(`${c.cca2} has no latlng`);
  coords[c.cca2] = [Math.round(c.latlng[0] * 100) / 100, Math.round(c.latlng[1] * 100) / 100];
}

writeFileSync(new URL("../src/lib/globe/land.json", import.meta.url), JSON.stringify({ unit: 0.1, rings }));
writeFileSync(new URL("../src/lib/globe/coords.json", import.meta.url), JSON.stringify(coords));
const points = rings.reduce((n, r) => n + r.length / 2, 0);
console.log(`${rings.length} rings, ${points} points, ${Object.keys(coords).length} coordinates`);
