"use client";

import { useEffect, useRef } from "react";
import { GLOBE_GREENS, SPHERE } from "@/lib/globe/colors";
import { drawHeroGlobe, heroGridPath, heroView, HERO_BASE, HERO_RADIUS, HERO_STILL } from "@/lib/globe/hero";

const C = HERO_BASE / 2;
const R = HERO_BASE * HERO_RADIUS;
const FRAME_MS = 1000 / 30;

/** The still globe: plain markup that depends on nothing, so the server and the browser render the same thing, and what stays if the canvas cannot be used. */
function StillGlobe() {
  return (
    <svg viewBox={`0 0 ${HERO_BASE} ${HERO_BASE}`} aria-hidden="true" focusable="false" className="absolute inset-0 size-full" data-testid="hero-globe-static">
      <defs>
        <radialGradient id="hero-sphere" cx="38%" cy="33%" r="75%">
          <stop offset="0" stopColor={SPHERE.core} />
          <stop offset="1" stopColor={SPHERE.edge} />
        </radialGradient>
      </defs>
      <circle cx={C} cy={C} r={R} fill="url(#hero-sphere)" />
      <path d={heroGridPath(HERO_STILL)} fill="none" stroke={GLOBE_GREENS.meridian} strokeOpacity={0.34} strokeWidth={1} />
      <circle cx={C} cy={C} r={R} fill="none" stroke={GLOBE_GREENS.outline} strokeWidth={2.2} />
    </svg>
  );
}

/**
 * The landing hero's large glowing globe (DESIGN.md "Landing hero"). A decorative picture, so it is hidden from screen readers.
 * The server renders the still SVG; after mount a flat 2D canvas (no WebGL) takes over and turns it once every 90 seconds,
 * about 30 frames a second, only while it is on screen and the tab is visible. Under reduced motion it draws one still frame.
 * If the canvas cannot be used the SVG stays. The land outlines load on demand.
 */
export function HeroGlobe({ className }: { className?: string }) {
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
    const still = box.querySelector<SVGElement>("svg");
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const reduced = mq?.matches ?? false;
    let land: Parameters<typeof drawHeroGlobe>[3] = null;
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
      drawHeroGlobe(g, size, reduced ? HERO_STILL : heroView(now - start), land);
      el.style.opacity = "1";
      if (still) still.style.opacity = "0";
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - lastDraw < FRAME_MS) return;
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
    const loaded = () => {
      if (dead) return;
      if (frame === 0) paint(start);
      sync();
    };
    import("@/lib/globe/land").then((m) => {
      land = m.LAND;
      loaded();
    }, loaded);

    return () => {
      dead = true;
      sizeObserver?.disconnect();
      visibility?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      el.style.opacity = "0";
      if (still) still.style.opacity = "";
    };
  }, []);

  return (
    <div ref={host} data-testid="hero-globe" aria-hidden="true" className={["hero-globe-glow relative aspect-square w-full", className].filter(Boolean).join(" ")}>
      <StillGlobe />
      <canvas ref={canvas} width={HERO_BASE} height={HERO_BASE} className="absolute inset-0 opacity-0" data-testid="hero-globe-canvas" />
    </div>
  );
}
