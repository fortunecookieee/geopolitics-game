"use client";

import { useEffect, useRef } from "react";
import { drawHeroGlobe, buildLandMask, dotGrid, heroView, HERO_BASE, HERO_DOTS, HERO_RADIUS, HERO_STILL, unproject } from "@/lib/globe/hero";
import { PIXEL_GREEN } from "@/lib/globe/colors";
import { isScrolling, subscribeScrolling } from "@/lib/scrollState";

const C = HERO_BASE / 2;
const R = HERO_BASE * HERO_RADIUS;
const CELL = (2 * R) / HERO_DOTS;
const FRAME_MS = 1000 / 30;

/**
 * The still globe: plain markup that depends on nothing, so the server and the browser render the same thing, and what stays if the
 * canvas cannot be used. The same dot grid as the canvas, all dim (the land is only known once its outlines have loaded).
 */
function StillGlobe() {
  const dots = dotGrid().filter((d) => unproject(d.x, d.y, HERO_STILL));
  const size = CELL * 0.56;
  return (
    <svg viewBox={`0 0 ${HERO_BASE} ${HERO_BASE}`} aria-hidden="true" focusable="false" className="absolute inset-0 size-full" data-testid="hero-globe-static">
      <g fill={PIXEL_GREEN} fillOpacity={0.2} shapeRendering="crispEdges">
        {dots.map((d) => (
          <rect key={`${d.x}:${d.y}`} x={(C + d.x * R - size / 2).toFixed(1)} y={(C - d.y * R - size / 2).toFixed(1)} width={size.toFixed(1)} height={size.toFixed(1)} />
        ))}
      </g>
    </svg>
  );
}

/**
 * The landing hero's large pixel globe (DESIGN.md 9.31). A decorative picture, so it is hidden from screen readers.
 * The server renders the still SVG; after mount a flat 2D canvas (no WebGL) takes over, draws chunky square dots (land bright, ocean dim, in the interface green) and turns it once every 90 seconds,
 * about 30 frames a second, only while it is on screen and the tab is visible. Under reduced motion it draws one still frame.
 * `still` forces that one frame (used for a lost game). If the canvas cannot be used the SVG stays. The land outlines load on demand.
 */
export function HeroGlobe({ className, still = false }: { className?: string; still?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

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
    const reduced = still || (mq?.matches ?? false); // `still` is the prop (a lost game holds one frame)
    let mask: Uint8Array | null = null;
    let size = 0;
    let onScreen = true;
    let frame = 0;
    let lastDraw = -Infinity;
    let dead = false;
    const start = performance.now();

    const paint = (now: number) => {
      if (size === 0) return;
      const dpr = el.width / size;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawHeroGlobe(g, size, reduced ? HERO_STILL : heroView(now - start), mask);
      el.style.opacity = "1";
      if (staticSvg) staticSvg.style.opacity = "0";
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - lastDraw < FRAME_MS) return;
      if (isScrolling()) return; // the globe holds its last frame while the page is being scrolled
      lastDraw = now;
      paint(now);
    };
    const sync = () => {
      const want = !reduced && onScreen && !document.hidden;
      if (want && frame === 0) frame = requestAnimationFrame(tick);
      if (!want && frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const resize = () => {
      size = box.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(size * dpr);
      el.height = Math.round(size * dpr);
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      if (frame === 0) paint(start);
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
    const loaded = () => {
      if (dead) return;
      if (frame === 0) paint(start);
      sync();
    };
    import("@/lib/globe/land").then((m) => {
      mask = buildLandMask(m.LAND);
      loaded();
    }, loaded);

    return () => {
      dead = true;
      sizeObserver?.disconnect();
      visibility?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      unsubscribe();
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      el.style.opacity = "0";
      if (staticSvg) staticSvg.style.opacity = "";
    };
  }, [still]);

  return (
    <div ref={host} data-testid="hero-globe" aria-hidden="true" className={["hero-globe-glow relative aspect-square w-full", className].filter(Boolean).join(" ")}>
      <StillGlobe />
      <canvas ref={canvas} width={HERO_BASE} height={HERO_BASE} className="absolute inset-0 opacity-0" data-testid="hero-globe-canvas" />
    </div>
  );
}
