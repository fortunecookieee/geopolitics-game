"use client";

import { useEffect, useRef } from "react";

/** The globe greens, taken from the logo (public/logo.png). Kept here, not as :root tokens, so the interface colour rules do not see them. */
export const GLOBE = { outline: "#43A185", meridian: "#219791", latitude: "#CCDEBD" } as const;

const SIZE = 28;
const TURN_MS = 20000; // one full turn
const FRAME_MS = 1000 / 30; // about 30 frames a second
const MERIDIANS = 4; // each is a full great circle, so 8 half-meridians show
const LATITUDES = [-0.43, 0.43]; // sine of the latitude (about 25 degrees)
const STEPS = 28;

/** The still globe, the same drawing as src/app/icon.svg. It is the server-rendered markup and what stays if animation is off or fails. */
function StaticGlobe() {
  return (
    <svg viewBox="0 0 32 32" width={SIZE} height={SIZE} aria-hidden="true" focusable="false" className="absolute inset-0" data-testid="globe-static">
      <g fill="none" strokeLinecap="round">
        <circle cx="16" cy="16" r="10.5" stroke={GLOBE.outline} strokeWidth="1.8" />
        <ellipse cx="16" cy="16" rx="5" ry="10.5" stroke={GLOBE.meridian} strokeWidth="1.5" />
        <path d="M16 5.5v21" stroke={GLOBE.meridian} strokeWidth="1.5" />
        <path d="M6.8 11h18.4M6.8 21h18.4" stroke={GLOBE.latitude} strokeWidth="1.4" />
      </g>
    </svg>
  );
}

function draw(ctx: CanvasRenderingContext2D, px: number, angle: number) {
  const c = px / 2;
  const r = (10.5 / 32) * px;
  ctx.clearRect(0, 0, px, px);
  ctx.lineCap = "round";
  ctx.lineWidth = (1.5 / 32) * px;
  for (let k = 0; k < MERIDIANS * 2; k++) {
    const lon = angle + (k * Math.PI) / MERIDIANS; // half-meridians, pole to pole
    ctx.strokeStyle = GLOBE.meridian;
    ctx.beginPath();
    for (let i = 0; i <= STEPS; i++) {
      const lat = -Math.PI / 2 + (i * Math.PI) / STEPS;
      const x = c + r * Math.cos(lat) * Math.sin(lon);
      const y = c - r * Math.sin(lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.globalAlpha = Math.cos(lon) >= 0 ? 1 : 0.28; // the far side is dimmer
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = GLOBE.latitude;
  ctx.lineWidth = (1.4 / 32) * px;
  for (const s of LATITUDES) {
    const half = r * Math.sqrt(1 - s * s);
    const y = c - r * s;
    ctx.beginPath();
    ctx.moveTo(c - half, y);
    ctx.lineTo(c + half, y);
    ctx.stroke();
  }
  ctx.strokeStyle = GLOBE.outline;
  ctx.lineWidth = (1.8 / 32) * px;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * The small wireframe globe beside the GEODOMINION name (task: logo and icon, DESIGN.md "Logo and icon"). The server renders
 * the still SVG; after mount a 2D canvas takes over and turns the meridians once every 20 seconds. No animation at all under
 * reduced motion; paused while off screen or in a hidden tab; capped at about 30 frames a second; if the canvas cannot be
 * used the SVG stays.
 */
export function GlobeMark() {
  const box = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const host = box.current;
    if (!el || !host) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = el.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return undefined;
    const still = host.querySelector<SVGElement>("svg");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(SIZE * dpr);
    el.width = px;
    el.height = px;
    const g = ctx;

    let onScreen = true;
    let frame = 0;
    let lastDraw = -Infinity;
    const start = performance.now();
    const running = () => frame !== 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - lastDraw < FRAME_MS) return;
      lastDraw = now;
      draw(g, px, (((now - start) % TURN_MS) / TURN_MS) * Math.PI * 2);
      el.style.opacity = "1";
      if (still) still.style.opacity = "0";
    };
    const sync = () => {
      const want = onScreen && !document.hidden;
      if (want && !running()) frame = requestAnimationFrame(tick);
      if (!want && running()) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
      sync();
    });
    observer?.observe(host);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      if (running()) cancelAnimationFrame(frame);
      frame = 0;
      el.style.opacity = "0";
      if (still) still.style.opacity = "";
    };
  }, []);

  return (
    <span ref={box} aria-hidden="true" className="relative inline-block shrink-0" style={{ width: SIZE, height: SIZE }}>
      <StaticGlobe />
      <canvas ref={canvas} width={SIZE} height={SIZE} className="absolute inset-0 opacity-0" style={{ width: SIZE, height: SIZE }} />
    </span>
  );
}
