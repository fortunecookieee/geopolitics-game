"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { centreOn, gridLines, visibleRuns, type View } from "@/lib/globe/math";
import { BASE, GlobeScene, RADIUS, type Marker, type SceneFocus } from "@/lib/globe/scene";
import { NEON } from "@/lib/globe/colors";
import { isScrolling, subscribeScrolling } from "@/lib/scrollState";

const C = BASE / 2;
const R = BASE * RADIUS;

/** Degrees of longitude per pixel of dragging at the middle of a globe whose radius is `radiusPx` pixels (the surface follows the pointer). */
export function degreesPerPixel(radiusPx: number): number {
  return (180 / Math.PI) / Math.max(1, radiusPx);
}

/** A view turned to a place (the start picture of both globes). */
export const viewAt = (lat: number, lng: number): View => centreOn(lat, lng);

/** The still neon globe: a dark ocean disc, the 15 degree grid, the halo and the rim, as plain SVG. Children (the game's markers) are drawn on top. */
export function NeonStill({ view, children }: { view: View; children?: ReactNode }) {
  const runs = gridLines(15).flatMap((line) => visibleRuns(line, view));
  const d = runs.map((run) => run.map(([x, y], i) => `${i ? "L" : "M"}${(C + R * x).toFixed(1)} ${(C - R * y).toFixed(1)}`).join("")).join("");
  return (
    <svg viewBox={`0 0 ${BASE} ${BASE}`} aria-hidden="true" focusable="false" className="absolute inset-0 size-full" data-testid="globe-static">
      <defs>
        <radialGradient id="neon-ocean" cx="38%" cy="33%" r="75%">
          <stop offset="0" stopColor={NEON.ocean.core} />
          <stop offset="1" stopColor={NEON.ocean.edge} />
        </radialGradient>
        <radialGradient id="neon-limb" cx="50%" cy="50%" r="50%">
          <stop offset="0.55" stopColor={NEON.ocean.limb} stopOpacity="0" />
          <stop offset="1" stopColor={NEON.ocean.limb} stopOpacity="0.85" />
        </radialGradient>
        <radialGradient id="neon-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0.89" stopColor={NEON.blue} stopOpacity="0.4" />
          <stop offset="0.93" stopColor={NEON.blue} stopOpacity="0.16" />
          <stop offset="1" stopColor={NEON.blue} stopOpacity="0" />
        </radialGradient>
        {children ? (
          <clipPath id="neon-disc">
            <circle r="8" />
          </clipPath>
        ) : null}
      </defs>
      <circle cx={C} cy={C} r={R * 1.085} fill="url(#neon-halo)" />
      <circle cx={C} cy={C} r={R} fill="url(#neon-ocean)" />
      <circle cx={C} cy={C} r={R} fill="url(#neon-limb)" />
      <path d={d} fill="none" stroke={NEON.blue} strokeOpacity={0.07} strokeWidth={3.2} strokeLinecap="round" />
      <path d={d} fill="none" stroke={NEON.blue} strokeOpacity={0.5} strokeWidth={0.8} strokeLinecap="round" />
      <circle cx={C} cy={C} r={R} fill="none" stroke={NEON.blue} strokeOpacity={0.22} strokeWidth={7} />
      <circle cx={C} cy={C} r={R} fill="none" stroke={NEON.blue} strokeOpacity={0.9} strokeWidth={1.4} />
      {children}
    </svg>
  );
}

export interface NeonGlobeProps {
  /** The countries to mark (the game); none on the landing page. */
  markers?: readonly Marker[];
  /** What to look at now (an attack, a pick, a conquest), or null for the slow drift. */
  focus?: SceneFocus | null;
  /** Where the globe first looks (also the still picture). */
  startView: View;
  /** The slow turn when nothing is shown, degrees a second. */
  driftDegPerS?: number;
  /** The server's still picture (NeonStill with whatever sits on it). */
  still: ReactNode;
  /** The key of the current focus, written on the host as data-focus. */
  focusKey?: string | null;
  className?: string;
}

/**
 * The neon globe (DESIGN.md 9.36), the one shared by the game screen and the landing hero so the two look identical. A dark Canvas 2D
 * orthographic sphere: a black ocean with a dark blue limb, a glowing blue 15 degree grid, land as glowing yellow-green outlines and a blue
 * halo, every glow made from two strokes (a wide faint one under a thin bright one). With markers and a focus it is the game's globe:
 * flag markers, a turn to the attack target, an arc and a neon ring. Without them it is the landing hero's: the slow drift, forever.
 * Both can be dragged sideways and up and down; letting go keeps the speed, which eases back to the drift.
 * The still SVG is the server's markup and the fallback; the canvas takes over after mount. Drawing pauses off screen and in a hidden tab,
 * and under reduced motion the globe never drifts, spins or tumbles: it jumps to the target and shows a still ring. It never calls loseContext().
 */
export function NeonGlobe({ markers = [], focus = null, startView, driftDegPerS, still, focusKey, className }: NeonGlobeProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const markerList = useMemo(() => [...markers], [markers]);
  // The first view and markers are fixed for the life of the globe (the scene is not rebuilt when the game reloads).
  const [first] = useState(() => ({ view: startView, markers: markerList }));
  const sceneRef = useRef<GlobeScene | null>(null);
  const redraw = useRef<() => void>(() => {});
  const focusRef = useRef<SceneFocus | null>(null);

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
    const staticSvg = box.querySelector<SVGElement>("svg");
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let reduced = mq?.matches ?? false;
    const scene = new GlobeScene({ land: null, reducedMotion: reduced, makeImage: () => new Image(), onDirty: () => redraw.current(), driftDegPerS }, first.view);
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
      if (staticSvg) staticSvg.style.opacity = "0";
    };
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const dt = last ? t - last : 0;
      if (isScrolling() && !scene.isDragging) return; // the globe holds its frame while the page is being scrolled (DESIGN.md 9.33)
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
    const unsubscribe = subscribeScrolling(() => {}); // keeps the shared scroll listener on while the globe runs
    const onMotion = () => {
      reduced = mq?.matches ?? false;
      scene.setReducedMotion(reduced);
      sync();
      redraw.current();
    };
    mq?.addEventListener?.("change", onMotion);

    // dragging: the surface follows the pointer; letting go keeps the speed, which eases back to the drift
    let lastX = 0;
    let lastY = 0;
    let lastT = 0;
    const onDown = (event: PointerEvent) => {
      if (reduced) return;
      lastX = event.clientX;
      lastY = event.clientY;
      lastT = performance.now();
      scene.dragBy(0, 0, 0);
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        // not every browser allows it; dragging still works while the pointer stays over the globe
      }
      el.style.cursor = "grabbing";
    };
    const onMove = (event: PointerEvent) => {
      if (!scene.isDragging) return;
      const now = performance.now();
      const k = degreesPerPixel(size * RADIUS);
      scene.dragBy(-(event.clientX - lastX) * k, (event.clientY - lastY) * k * 0.6, Math.max(1, now - lastT));
      lastX = event.clientX;
      lastY = event.clientY;
      lastT = now;
      if (frame === 0) paint(now, 0);
    };
    const onUp = () => {
      scene.endDrag();
      el.style.cursor = "grab";
    };
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);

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
      start, // no outlines: the grid and the markers still draw
    );

    return () => {
      dead = true;
      sceneRef.current = null;
      redraw.current = () => {};
      sizeObserver?.disconnect();
      visibility?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      unsubscribe();
      mq?.removeEventListener?.("change", onMotion);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      if (frame !== 0) cancelAnimationFrame(frame);
      if (pending !== 0) cancelAnimationFrame(pending);
      el.style.opacity = "0";
      if (staticSvg) staticSvg.style.opacity = "";
    };
  }, [first, driftDegPerS]);

  // new markers (a soldier count or an owner changed) and a new focus are handed to the scene as they arrive
  useEffect(() => {
    sceneRef.current?.setMarkers(markerList);
    redraw.current();
  }, [markerList]);
  const key = focus?.key ?? null;
  useEffect(() => {
    focusRef.current = focus;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setFocus(focus, performance.now());
    redraw.current();
    // the ring colour only matters for the moment that starts it, so it is read when the key changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div ref={host} className={["relative aspect-square", className].filter(Boolean).join(" ")} data-focus={focusKey ?? key ?? undefined}>
      {still}
      <canvas ref={canvas} width={BASE} height={BASE} aria-hidden="true" className="absolute inset-0 opacity-0 [touch-action:pan-y]" data-testid="globe-canvas" />
    </div>
  );
}

