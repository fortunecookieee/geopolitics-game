// The globe's picture and its motion (no React). One GlobeScene holds the view (which part of the earth faces us), the ten
// markers and the current focus, advances them in time (`advance`) and paints them (`draw`) onto a 2D canvas context with an
// orthographic projection. Time is always passed in, so the motion can be tested without a clock.

import { MARKER_HALO, MARKER_TEXT, NEON, STRIKE } from "./colors";
import { coordsOf } from "./coords";
import type { Land } from "./land";
import {
  ARC_MS,
  CONQUEST_MS,
  DRIFT_DEG_PER_S,
  FADE_MS,
  PULSE_MS,
  ROTATE_MS,
  arcPoints,
  centreOn,
  clamp01,
  easeInOutCubic,
  lerpView,
  normLon,
  project,
  strikeRings,
  turnDegrees,
  type View,
} from "./math";

/** One game country on the globe: where it is, who owns it (their colour) and its soldiers. */
export interface Marker {
  code: string;
  lat: number;
  lng: number;
  color: string;
  soldiers: number;
}

/** What to look at (see focus.ts). `ringColor` is the new owner's colour for a conquest. */
export interface SceneFocus {
  key: string;
  kind: "pick" | "battle" | "conquest";
  target: string;
  attacker: string | null;
  ringColor?: string;
}

/** The size every painted length is a multiple of: all lengths below are for a globe 448 units wide. */
export const BASE = 448;
export const RADIUS = 0.46; // of the width
/** The marker's flag disc and ring, in base units. */
export const DISC = 8;
export const MARKER_RING = 10;

export interface SceneOptions {
  land: Land | null;
  reducedMotion: boolean;
  /** Makes an image to load a flag into (the browser's `new Image()`); absent in tests. */
  makeImage?: () => HTMLImageElement;
  /** Called when a flag has loaded and the picture should be painted again. */
  onDirty?: () => void;
  /** The slow turn when nothing is being shown, in degrees a second (default DRIFT_DEG_PER_S). */
  driftDegPerS?: number;
}

/** The fastest a flick may leave the globe spinning, in degrees a second. */
export const MAX_FLICK_DEG_PER_S = 360;
/** Time constant (ms) of the easing from a flick back to the slow drift (or to rest). */
export const FLICK_EASE_MS = 1400;

/** "#rrggbb" as an rgba() string, for gradients (a canvas gradient stop cannot take an alpha separately). */
export function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

interface Active {
  f: SceneFocus;
  /** When this moment began. */
  at: number;
  /** When the globe has finished turning to it (the arc and rings start then). */
  arrive: number;
}

/** How long a moment's own animation lasts after the globe has arrived. */
const animLength = (kind: SceneFocus["kind"]) => (kind === "conquest" ? CONQUEST_MS : Math.max(PULSE_MS, ARC_MS));

export class GlobeScene {
  view: View;
  private markers = new Map<string, Marker>();
  private focus: Active | null = null;
  private leaving: (Active & { since: number }) | null = null;
  private tween: { from: View; to: View; start: number; end: number } | null = null;
  private flags = new Map<string, HTMLImageElement | null>();
  private land: Land | null;
  private reduced: boolean;
  private opts: SceneOptions;
  /** East-west spin in degrees a second: the slow drift, or what a flick left over (it eases back to the drift). */
  private velocity: number;
  private dragging = false;

  constructor(opts: SceneOptions, view: View = { lon: 0, lat: 20 }) {
    this.opts = opts;
    this.land = opts.land;
    this.reduced = opts.reducedMotion;
    this.view = { ...view };
    this.velocity = opts.driftDegPerS ?? DRIFT_DEG_PER_S;
  }

  /** The spin the globe settles to when nothing is shown. */
  private get drift(): number {
    return this.opts.driftDegPerS ?? DRIFT_DEG_PER_S;
  }

  /** The person is turning the globe by hand: it follows the pointer by (dLon, dLat) degrees over `dtMs`, and remembers the speed. A turn in progress is dropped. */
  dragBy(dLon: number, dLat: number, dtMs: number) {
    if (this.reduced) return;
    this.dragging = true;
    this.tween = null;
    this.view = { lon: normLon(this.view.lon + dLon), lat: Math.max(-60, Math.min(60, this.view.lat + dLat)) };
    if (dtMs > 0) {
      const v = Math.max(-MAX_FLICK_DEG_PER_S, Math.min(MAX_FLICK_DEG_PER_S, (dLon / dtMs) * 1000));
      this.velocity = this.velocity * 0.5 + v * 0.5;
    }
  }
  /** The hand lets go: the globe keeps coasting and eases back to the drift (see `advance`). */
  endDrag() {
    this.dragging = false;
  }
  get isDragging(): boolean {
    return this.dragging;
  }

  setLand(land: Land | null) {
    this.land = land;
  }
  setReducedMotion(reduced: boolean) {
    this.reduced = reduced;
    if (reduced) this.tween = null;
  }
  setMarkers(list: readonly Marker[]) {
    this.markers = new Map(list.map((m) => [m.code, m]));
  }

  /** The moment being shown, or null. */
  get current(): SceneFocus | null {
    return this.focus?.f ?? null;
  }
  get turning(): boolean {
    return this.tween !== null;
  }

  /**
   * A new key starts a new moment: the globe turns to the target (about 1.3s, eased; at once under reduced motion or when it
   * is already facing it), then the arc draws and the ring pulses. The same key changes nothing but the ring colour. null
   * lets what was showing fade out.
   */
  setFocus(f: SceneFocus | null, now: number) {
    if (f && this.focus && f.key === this.focus.f.key) {
      this.focus.f = f;
      return;
    }
    if (!f && !this.focus) return;
    if (this.focus) this.leaving = { ...this.focus, since: now };
    if (!f) {
      this.focus = null;
      return;
    }
    let arrive = now;
    this.tween = null;
    this.velocity = 0; // a moment on show holds the globe still (no drift, no coasting)
    const marker = this.markers.get(f.target);
    const at = marker ? ([marker.lat, marker.lng] as [number, number]) : coordsOf(f.target);
    if (at) {
      const to = centreOn(at[0], at[1]);
      if (this.reduced || turnDegrees(this.view, to) < 2) {
        this.view = to;
      } else {
        this.tween = { from: { ...this.view }, to, start: now, end: now + ROTATE_MS };
        arrive = now + ROTATE_MS;
      }
    }
    this.focus = { f, at: now, arrive };
  }

  /** Moves the globe on to time `now` (ms): finishes a turn in progress, and drifts slowly when nothing is being shown. */
  advance(now: number, dtMs: number) {
    if (this.leaving && now - this.leaving.since >= FADE_MS) this.leaving = null;
    if (this.tween) {
      const t = clamp01((now - this.tween.start) / (this.tween.end - this.tween.start));
      this.view = lerpView(this.tween.from, this.tween.to, easeInOutCubic(t));
      if (t >= 1) this.tween = null;
    } else if (!this.reduced && !this.dragging) {
      // the drift (only when nothing is being shown) and any coasting after a flick, which eases back to it
      const base = !this.focus && !this.leaving ? this.drift : 0;
      this.velocity += (base - this.velocity) * (1 - Math.exp(-dtMs / FLICK_EASE_MS));
      if (Math.abs(this.velocity) > 0.001) this.view = { lon: normLon(this.view.lon + (this.velocity * dtMs) / 1000), lat: this.view.lat };
    }
  }

  /** True while the picture is moving by itself: turning, fading, or a ring/arc animating. Drift does not count (it stops whenever this is true). */
  busy(now: number): boolean {
    if (this.reduced) return false;
    if (this.tween || this.leaving || this.dragging) return true;
    if (Math.abs(this.velocity - this.drift) > 4) return true; // still coasting after a flick
    return !!this.focus && now < this.focus.arrive + animLength(this.focus.f.kind);
  }

  // ---------------------------------------------------------------- painting

  draw(ctx: CanvasRenderingContext2D, size: number, now: number) {
    const s = size / BASE;
    const c = size / 2;
    const R = size * RADIUS;
    ctx.clearRect(0, 0, size, size);

    // the halo: a soft blue glow just outside the rim (a gradient ring, not a blur)
    const halo = ctx.createRadialGradient(c, c, R * 0.97, c, c, R * 1.085);
    halo.addColorStop(0, rgba(NEON.blue, 0.4));
    halo.addColorStop(0.3, rgba(NEON.blue, 0.16));
    halo.addColorStop(1, rgba(NEON.blue, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(c, c, R * 1.085, 0, Math.PI * 2);
    ctx.fill();

    // the ocean: black, with a subtle dark blue limb
    const ocean = ctx.createRadialGradient(c - 0.25 * R, c - 0.3 * R, 0.1 * R, c, c, R);
    ocean.addColorStop(0, NEON.ocean.core);
    ocean.addColorStop(1, NEON.ocean.edge);
    ctx.fillStyle = ocean;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fill();
    const limb = ctx.createRadialGradient(c, c, 0.55 * R, c, c, R);
    limb.addColorStop(0, rgba(NEON.ocean.limb, 0));
    limb.addColorStop(1, rgba(NEON.ocean.limb, 0.85));
    ctx.fillStyle = limb;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    this.drawGrid(ctx, c, R, s);
    this.drawLand(ctx, c, R, s);

    // the rim, glowing the same way
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    this.glow(ctx, NEON.blue, 7 * s, 0.22, 1.4 * s, 0.9);
    ctx.globalAlpha = 1;

    if (this.leaving) this.drawFocus(ctx, this.leaving, c, R, s, now, 1 - clamp01((now - this.leaving.since) / FADE_MS));
    if (this.focus) this.drawFocus(ctx, this.focus, c, R, s, now, 1);
    this.drawMarkers(ctx, c, R, s);
  }

  /**
   * Neon glow without any blur: the path already on the context is stroked twice, a wide low-alpha pass and then a thin bright one.
   * (Canvas shadowBlur is slow and its cost grows with every line; two strokes cost the same whatever the glow.)
   */
  private glow(ctx: CanvasRenderingContext2D, color: string, wide: number, wideAlpha: number, thin: number, thinAlpha: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = wide;
    ctx.globalAlpha = wideAlpha;
    ctx.stroke();
    ctx.lineWidth = thin;
    ctx.globalAlpha = thinAlpha;
    ctx.stroke();
  }

  /** Runs `polyline` through points, lifting the pen where the earth turns away from us. */
  private trace(ctx: CanvasRenderingContext2D, c: number, R: number, points: Iterable<[number, number]>) {
    let down = false;
    for (const [lat, lng] of points) {
      const p = project(lat, lng, this.view);
      if (p.z <= 0) {
        down = false;
        continue;
      }
      const x = c + R * p.x;
      const y = c - R * p.y;
      if (down) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      down = true;
    }
  }

  /** A glowing blue latitude/longitude grid every 15 degrees across the whole sphere. */
  private drawGrid(ctx: CanvasRenderingContext2D, c: number, R: number, s: number) {
    ctx.beginPath();
    for (let lng = -180; lng < 180; lng += 15) {
      const line: [number, number][] = [];
      for (let lat = -90; lat <= 90; lat += 5) line.push([lat, lng]);
      this.trace(ctx, c, R, line);
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const line: [number, number][] = [];
      for (let lng = -180; lng <= 180; lng += 5) line.push([lat, lng]);
      this.trace(ctx, c, R, line);
    }
    this.glow(ctx, NEON.blue, 3.2 * s, 0.07, 0.8 * s, 0.5);
    ctx.globalAlpha = 1;
  }

  /** The land as OUTLINES ONLY (no fill), glowing yellow-green. */
  private drawLand(ctx: CanvasRenderingContext2D, c: number, R: number, s: number) {
    if (!this.land) return;
    const u = this.land.unit;
    ctx.beginPath();
    for (const ring of this.land.rings) {
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < ring.length; i += 2) pts.push([ring[i + 1] * u, ring[i] * u]);
      this.trace(ctx, c, R, pts);
    }
    this.glow(ctx, NEON.land, 4.5 * s, 0.16, 1.15 * s, 0.95);
    ctx.globalAlpha = 1;
  }

  private position(code: string): { x: number; y: number; z: number; lat: number; lng: number } | null {
    const m = this.markers.get(code);
    const at = m ? ([m.lat, m.lng] as [number, number]) : coordsOf(code);
    if (!at) return null;
    return { ...project(at[0], at[1], this.view), lat: at[0], lng: at[1] };
  }

  /** The arc, the target's rings and the attacker's weaker ring for one moment. */
  private drawFocus(ctx: CanvasRenderingContext2D, a: Active, c: number, R: number, s: number, now: number, fade: number) {
    const { f } = a;
    const elapsed = now - a.arrive;
    if (elapsed < 0 && !this.reduced) return; // still turning: the rings and the arc start when it arrives
    const target = this.position(f.target);
    const attacker = f.attacker ? this.position(f.attacker) : null;
    ctx.save();
    ctx.lineCap = "round";

    if (attacker && target) {
      const progress = this.reduced ? 1 : clamp01(elapsed / ARC_MS);
      const all = arcPoints([attacker.lat, attacker.lng], [target.lat, target.lng], 48, 0.28);
      const upto = Math.max(1, Math.round(progress * (all.length - 1)));
      ctx.beginPath();
      let down = false;
      let head: [number, number] | null = null;
      for (let i = 0; i <= upto; i++) {
        const [lat, lng, lift] = all[i];
        const p = project(lat, lng, this.view);
        if (p.z <= 0) {
          down = false;
          continue;
        }
        const x = c + R * p.x * (1 + lift);
        const y = c - R * p.y * (1 + lift);
        if (down) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        down = true;
        head = [x, y];
      }
      this.glow(ctx, STRIKE, 7 * s, 0.25 * fade, 2 * s, 0.9 * fade);
      if (head && progress < 1) {
        ctx.fillStyle = STRIKE;
        ctx.globalAlpha = fade;
        ctx.beginPath();
        ctx.arc(head[0], head[1], 3 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (attacker && attacker.z > 0) {
      // the attacker: the same neon, much weaker (thin, half as bright, no glow, no pulse)
      ctx.globalAlpha = 0.45 * fade;
      ctx.strokeStyle = STRIKE;
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.arc(c + R * attacker.x, c - R * attacker.y, 13 * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (target && target.z > 0) {
      const tx = c + R * target.x;
      const ty = c - R * target.y;
      if (f.kind === "conquest") {
        const colour = f.ringColor ?? STRIKE;
        const t = this.reduced ? 0 : clamp01(elapsed / CONQUEST_MS);
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(tx, ty, (13 + 22 * t) * s, 0, Math.PI * 2);
        const k = (this.reduced ? 0.9 : 1 - t) * fade;
        this.glow(ctx, colour, 8 * s, 0.22 * k, 2.4 * s, k);
        ctx.globalAlpha = (this.reduced ? 0.25 : 0.35 * (1 - t)) * fade;
        ctx.beginPath();
        ctx.arc(tx, ty, 13 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (const ring of strikeRings(elapsed, this.reduced)) {
          ctx.beginPath();
          ctx.arc(tx, ty, (13 + 10 * ring.grow) * s, 0, Math.PI * 2);
          // a wide low-alpha pass under a thin bright one: the glow (thicker when motion is reduced, where the ring stands still)
          this.glow(ctx, STRIKE, (this.reduced ? 11 : 8) * ring.width * s, 0.22 * ring.alpha * fade, 2 * ring.width * s, ring.alpha * fade);
        }
      }
    }
    ctx.restore();
  }

  private flagFor(code: string): HTMLImageElement | null {
    if (this.flags.has(code)) return this.flags.get(code) ?? null;
    if (!this.opts.makeImage) return null;
    this.flags.set(code, null);
    const img = this.opts.makeImage();
    img.onload = () => {
      this.flags.set(code, img);
      this.opts.onDirty?.();
    };
    img.onerror = () => this.flags.set(code, null);
    img.src = `/flags/${code.toLowerCase()}.svg`;
    return null;
  }

  private drawMarkers(ctx: CanvasRenderingContext2D, c: number, R: number, s: number) {
    const shown = [...this.markers.values()]
      .map((m) => ({ m, p: project(m.lat, m.lng, this.view) }))
      .filter(({ p }) => p.z > 0.02)
      .sort((a, b) => a.p.z - b.p.z);
    for (const { m, p } of shown) {
      const x = c + R * p.x;
      const y = c - R * p.y;
      const r = DISC * s;
      ctx.globalAlpha = Math.min(1, p.z / 0.2); // fades out over the edge instead of popping
      // a dark backing under the flag and its ring, so a bright coastline never runs through the marker
      ctx.fillStyle = MARKER_HALO;
      ctx.beginPath();
      ctx.arc(x, y, (MARKER_RING + 2.5) * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      const flag = this.flagFor(m.code);
      let drawn = false;
      if (flag) {
        try {
          ctx.drawImage(flag, x - r * (4 / 3), y - r, r * (8 / 3), r * 2);
          drawn = true;
        } catch {
          drawn = false;
        }
      }
      if (!drawn) {
        ctx.fillStyle = NEON.ocean.core;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.restore();
      ctx.globalAlpha = Math.min(1, p.z / 0.2);
      ctx.strokeStyle = m.color; // the thin ring in the owner's colour
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.arc(x, y, MARKER_RING * s, 0, Math.PI * 2);
      ctx.stroke();
      // the soldiers beside it
      ctx.font = `600 ${Math.round(12 * s)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 3 * s;
      ctx.strokeStyle = MARKER_HALO;
      ctx.strokeText(String(m.soldiers), x + (MARKER_RING + 4) * s, y);
      ctx.fillStyle = MARKER_TEXT;
      ctx.fillText(String(m.soldiers), x + (MARKER_RING + 4) * s, y);
      ctx.globalAlpha = 1;
    }
  }
}

