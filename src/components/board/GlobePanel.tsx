"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ownerSlot, type Display, type GameView } from "@/lib/board";
import { GLOBE_GREENS, MARKER_HALO, MARKER_TEXT, SPHERE } from "@/lib/globe/colors";
import { COORDS } from "@/lib/globe/coords";
import type { GlobeFocus } from "@/lib/globe/focus";
import { centreOn, gridLines, project, visibleRuns, type View } from "@/lib/globe/math";
import { BASE, DISC, GlobeScene, MARKER_RING, RADIUS, type Marker, type SceneFocus } from "@/lib/globe/scene";
import { OWNER_COLORS } from "@/lib/ownerColors";

/** The markers for the ten countries from the game view and what the board is showing now (owner colour and soldiers). */
export function markersOf(game: GameView, display: Display): Marker[] {
  return game.countries.flatMap((c) => {
    const at = COORDS[c.code];
    if (!at) return [];
    const now = display.countries[c.code] ?? { ownerId: c.ownerId, soldiers: c.soldiers };
    return [{ code: c.code, lat: at[0], lng: at[1], soldiers: now.soldiers, color: OWNER_COLORS[Math.max(0, Math.min(9, ownerSlot(game.players, now.ownerId)))] }];
  });
}

/** The view the globe starts with (and the static picture shows): turned to the person's own country, else the first one. */
export function startView(game: GameView): View {
  const home = game.countries.find((c) => c.ownerId === game.humanPlayerId) ?? game.countries[0];
  const at = home ? COORDS[home.code] : undefined;
  return at ? centreOn(at[0], at[1]) : { lon: 0, lat: 20 };
}

const C = BASE / 2;
const R = BASE * RADIUS;

/**
 * The still globe: the same drawing the canvas makes without the land and the motion (sphere, graticule, the ten markers).
 * It is plain server-renderable markup that depends only on the props, so the canvas can take over without a mismatch, and it
 * is what stays if the canvas cannot be used.
 */
function StaticGlobe({ markers, view }: { markers: readonly Marker[]; view: View }) {
  const runs = gridLines().flatMap((line) => visibleRuns(line, view));
  const d = runs.map((run) => run.map(([x, y], i) => `${i ? "L" : "M"}${(C + R * x).toFixed(1)} ${(C - R * y).toFixed(1)}`).join("")).join("");
  const shown = markers
    .map((m) => ({ m, p: project(m.lat, m.lng, view) }))
    .filter(({ p }) => p.z > 0.02)
    .sort((a, b) => a.p.z - b.p.z);
  return (
    <svg viewBox={`0 0 ${BASE} ${BASE}`} aria-hidden="true" focusable="false" className="absolute inset-0 size-full" data-testid="globe-static">
      <defs>
        <radialGradient id="globe-sphere" cx="38%" cy="33%" r="75%">
          <stop offset="0" stopColor={SPHERE.core} />
          <stop offset="1" stopColor={SPHERE.edge} />
        </radialGradient>
        {shown.map(({ m }) => (
          <clipPath key={m.code} id={`globe-clip-${m.code}`}>
            <circle r={DISC} />
          </clipPath>
        ))}
      </defs>
      <circle cx={C} cy={C} r={R} fill="url(#globe-sphere)" />
      <path d={d} fill="none" stroke={GLOBE_GREENS.meridian} strokeOpacity={0.28} strokeWidth={0.8} />
      <circle cx={C} cy={C} r={R} fill="none" stroke={GLOBE_GREENS.outline} strokeOpacity={0.7} strokeWidth={1.6} />
      {shown.map(({ m, p }) => (
        <g key={m.code} data-marker={m.code} transform={`translate(${(C + R * p.x).toFixed(1)} ${(C - R * p.y).toFixed(1)})`}>
          <g clipPath={`url(#globe-clip-${m.code})`}>
            <rect x={-DISC} y={-DISC} width={DISC * 2} height={DISC * 2} fill={SPHERE.core} />
            <image href={`/flags/${m.code.toLowerCase()}.svg`} x={-DISC * (4 / 3)} y={-DISC} width={DISC * (8 / 3)} height={DISC * 2} preserveAspectRatio="none" />
          </g>
          <circle r={MARKER_RING} fill="none" stroke={m.color} strokeWidth={2} />
          <text x={MARKER_RING + 4} y={0} dominantBaseline="central" fontSize={12} fontWeight={600} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fill={MARKER_TEXT} stroke={MARKER_HALO} strokeWidth={3} paintOrder="stroke">
            {m.soldiers}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** The one line under the globe: what it is looking at. */
function caption(game: GameView, focus: GlobeFocus | null): string | null {
  if (!focus) return null;
  const name = (code: string | null) => game.countries.find((c) => c.code === code)?.name.toUpperCase() ?? "?";
  if (focus.kind === "conquest") return `> ${name(focus.target)} CONQUERED`;
  return focus.attacker ? `> ${name(focus.attacker)} ATTACKS ${name(focus.target)}` : `> TARGET: ${name(focus.target)}`;
}

/**
 * The attack globe (DESIGN.md "Game globe"): a dark Canvas 2D orthographic sphere (a flat 2D canvas, no 3D graphics context) with faint land outlines and a
 * graticule in the logo greens, and each game country as a marker (flag disc, owner-colour ring, soldier count). The country
 * cards stay the control; this only shows. When an attack target is picked, or a rival attacks the person, it turns to the
 * target (about 1.3s), draws an arc from the attacker and pulses a neon ring; a conquest flashes the new owner's colour.
 * Idle it drifts slowly, only while the tab is visible and the panel is on screen. Under reduced motion it never spins or
 * drifts: it jumps to the target and shows a still ring. The still SVG is the server markup and the fallback.
 */
export function GlobePanel({ game, display, focus }: { game: GameView; display: Display; focus: GlobeFocus | null }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const markers = useMemo(() => markersOf(game, display), [game, display]);
  // The first view is fixed for the life of the panel (the scene is not rebuilt when the game reloads).
  const [first] = useState(() => ({ view: startView(game), markers }));
  const sceneRef = useRef<GlobeScene | null>(null);
  const redraw = useRef<() => void>(() => {});
  const focusRef = useRef<SceneFocus | null>(null); // what the scene should be showing, whether or not the canvas is ready yet

  // The new owner's colour for a conquest flash.
  const ringColor = focus?.newOwnerId ? OWNER_COLORS[Math.max(0, Math.min(9, ownerSlot(game.players, focus.newOwnerId)))] : undefined;

  useEffect(() => {
    const el = canvas.current;
    const box = host.current;
    if (!el || !box) return undefined;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = el.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return undefined; // the still SVG stays
    const g = ctx;
    const still = box.querySelector<SVGElement>("svg");
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reduced = mq?.matches ?? false;
    const scene = new GlobeScene({ land: null, reducedMotion: reduced, makeImage: () => new Image(), onDirty: () => redraw.current() }, first.view);
    sceneRef.current = scene;
    scene.setMarkers(first.markers);

    let size = 0;
    let ready = false; // the canvas replaces the SVG only after the land has loaded (or failed), so nothing pops in
    let onScreen = true;
    let frame = 0;
    let pending = 0;
    let last = 0;
    let lastPaint = -Infinity;
    let dead = false;

    const paint = (t: number, dt: number) => {
      if (!ready || size === 0) return;
      scene.advance(t, dt);
      g.setTransform(1, 0, 0, 1, 0, 0);
      const dpr = el.width / size;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene.draw(g, size, t);
      el.style.opacity = "1";
      if (still) still.style.opacity = "0";
    };
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const dt = last ? t - last : 0;
      if (!scene.busy(t) && t - lastPaint < 33) return; // idle: about 30 frames a second; moving: every frame
      last = t;
      lastPaint = t;
      paint(t, dt);
    };
    const sync = () => {
      const want = !reduced && onScreen && !document.hidden && ready;
      if (want && frame === 0) {
        last = 0;
        frame = requestAnimationFrame(loop);
      }
      if (!want && frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    // With reduced motion nothing runs by itself: the picture is painted again only when something changes.
    redraw.current = () => {
      if (!reduced || pending !== 0) return;
      pending = requestAnimationFrame((t) => {
        pending = 0;
        paint(t, 0);
      });
    };

    const resize = () => {
      size = box.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(size * dpr);
      el.height = Math.round(size * dpr);
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      if (reduced) redraw.current();
    };
    resize();
    const sizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    sizeObserver?.observe(box);
    const visibility = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
      sync();
    });
    visibility?.observe(box);
    document.addEventListener("visibilitychange", sync);
    const onMotion = () => {
      reduced = mq?.matches ?? false;
      scene.setReducedMotion(reduced);
      sync();
      redraw.current();
    };
    mq?.addEventListener?.("change", onMotion);

    const start = () => {
      if (dead) return;
      ready = true;
      sync();
      redraw.current();
    };
    import("@/lib/globe/land").then(
      (m) => {
        scene.setLand(m.LAND);
        start();
      },
      start, // no outlines: the graticule and the markers still draw
    );

    return () => {
      dead = true;
      sceneRef.current = null;
      redraw.current = () => {};
      sizeObserver?.disconnect();
      visibility?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      mq?.removeEventListener?.("change", onMotion);
      if (frame !== 0) cancelAnimationFrame(frame);
      if (pending !== 0) cancelAnimationFrame(pending);
      el.style.opacity = "0";
      if (still) still.style.opacity = "";
    };
  }, [first]);

  // new markers (a soldier count or an owner changed) and a new focus are handed to the scene as they arrive
  useEffect(() => {
    sceneRef.current?.setMarkers(markers);
    redraw.current();
  }, [markers]);
  const key = focus?.key ?? null;
  useEffect(() => {
    focusRef.current = focus ? { key: focus.key, kind: focus.kind, target: focus.target, attacker: focus.attacker, ringColor } : null;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setFocus(focusRef.current, performance.now());
    redraw.current();
    // the ring colour only matters for the moment that starts it, so it is read when the key changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const text = caption(game, focus);
  return (
    <figure className="flex flex-col gap-2" data-testid="globe">
      <div ref={host} className="relative mx-auto aspect-square w-full max-w-[28rem] lg:w-[64%] lg:max-w-none" data-focus={key ?? undefined}>
        <StaticGlobe markers={markers} view={first.view} />
        <canvas ref={canvas} width={BASE} height={BASE} aria-hidden="true" className="absolute inset-0 opacity-0" data-testid="globe-canvas" />
      </div>
      <figcaption data-testid="globe-caption" className="min-h-5 text-center font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground">
        {text ?? " "}
      </figcaption>
    </figure>
  );
}
