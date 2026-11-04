// The globe's picture and its motion (no React). One GlobeScene holds the view (which part of the earth faces us), the ten
// markers and the current focus, advances them in time (`advance`) and paints them (`draw`) onto a 2D canvas context with an
// orthographic projection. Time is always passed in, so the motion can be tested without a clock.

import { GLOBE_GREENS, MARKER_HALO, MARKER_TEXT, SPHERE, STRIKE } from "./colors";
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

  constructor(opts: SceneOptions, view: View = { lon: 0, lat: 20 }) {
    this.opts = opts;
    this.land = opts.land;
    this.reduced = opts.reducedMotion;
    this.view = { ...view };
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
    } else if (!this.reduced && !this.focus && !this.leaving) {
      this.view = { lon: normLon(this.view.lon + (DRIFT_DEG_PER_S * dtMs) / 1000), lat: this.view.lat };
    }
  }

  /** True while the picture is moving by itself: turning, fading, or a ring/arc animating. Drift does not count (it stops whenever this is true). */
  busy(now: number): boolean {
    if (this.reduced) return false;
    if (this.tween || this.leaving) return true;
    return !!this.focus && now < this.focus.arrive + animLength(this.focus.f.kind);
  }

  // ---------------------------------------------------------------- painting

  draw(ctx: CanvasRenderingContext2D, size: number, now: number) {
    const s = size / BASE;
    const c = size / 2;
    const R = size * RADIUS;
    ctx.clearRect(0, 0, size, size);

    // the sphere
    const sphere = ctx.createRadialGradient(c - 0.3 * R, c - 0.35 * R, 0.1 * R, c, c, R);
    sphere.addColorStop(0, SPHERE.core);
    sphere.addColorStop(1, SPHERE.edge);
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fill();

    this.drawGrid(ctx, c, R, s);
    this.drawLand(ctx, c, R, s);

    ctx.globalAlpha = 1;
    ctx.strokeStyle = GLOBE_GREENS.outline;
    ctx.lineWidth = 1.6 * s;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (this.leaving) this.drawFocus(ctx, this.leaving, c, R, s, now, 1 - clamp01((now - this.leaving.since) / FADE_MS));
    if (this.focus) this.drawFocus(ctx, this.focus, c, R, s, now, 1);
    this.drawMarkers(ctx, c, R, s);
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

  private drawGrid(ctx: CanvasRenderingContext2D, c: number, R: number, s: number) {
    ctx.lineWidth = 0.8 * s;
    ctx.strokeStyle = GLOBE_GREENS.meridian;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    for (let lng = -180; lng < 180; lng += 30) {
      const line: [number, number][] = [];
      for (let lat = -90; lat <= 90; lat += 5) line.push([lat, lng]);
      this.trace(ctx, c, R, line);
    }
    ctx.stroke();
    ctx.strokeStyle = GLOBE_GREENS.latitude;
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    for (let lat = -60; lat <= 60; lat += 30) {
      const line: [number, number][] = [];
      for (let lng = -180; lng <= 180; lng += 5) line.push([lat, lng]);
      this.trace(ctx, c, R, line);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawLand(ctx: CanvasRenderingContext2D, c: number, R: number, s: number) {
    if (!this.land) return;
    const u = this.land.unit;
    ctx.lineWidth = 0.9 * s;
    ctx.strokeStyle = GLOBE_GREENS.outline;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    for (const ring of this.land.rings) {
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < ring.length; i += 2) pts.push([ring[i + 1] * u, ring[i] * u]);
      this.trace(ctx, c, R, pts);
    }
    ctx.stroke();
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
      ctx.strokeStyle = STRIKE;
      ctx.lineWidth = 2 * s;
      ctx.shadowColor = STRIKE;
      ctx.shadowBlur = 10 * s;
      ctx.globalAlpha = 0.9 * fade;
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
      ctx.stroke();
      if (head && progress < 1) {
        ctx.fillStyle = STRIKE;
        ctx.beginPath();
        ctx.arc(head[0], head[1], 3 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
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
        ctx.strokeStyle = colour;
        ctx.fillStyle = colour;
        ctx.shadowColor = colour;
        ctx.shadowBlur = 10 * s;
        ctx.lineWidth = 2.4 * s;
        ctx.globalAlpha = (this.reduced ? 0.9 : 1 - t) * fade;
        ctx.beginPath();
        ctx.arc(tx, ty, (13 + 22 * t) * s, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = (this.reduced ? 0.25 : 0.35 * (1 - t)) * fade;
        ctx.beginPath();
        ctx.arc(tx, ty, 13 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = STRIKE;
        ctx.shadowColor = STRIKE;
        ctx.shadowBlur = (this.reduced ? 14 : 10) * s;
        for (const ring of strikeRings(elapsed, this.reduced)) {
          ctx.globalAlpha = ring.alpha * fade;
          ctx.lineWidth = 2 * ring.width * s;
          ctx.beginPath();
          ctx.arc(tx, ty, (13 + 10 * ring.grow) * s, 0, Math.PI * 2);
          ctx.stroke();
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
        ctx.fillStyle = SPHERE.core;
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

