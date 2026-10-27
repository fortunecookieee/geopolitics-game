"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePrefersReducedMotion } from "@/components/webgl";
import { cn } from "cn";

/**
 * The two overlay layers of a metal panel (DESIGN.md 9.13): the drifting sheen and the pointer glare. Decorative and
 * absolutely positioned under the content. Used by MetalPanel and by HudPanel's `metal` option.
 *
 * The layers look after themselves, and only after they have hydrated, so nothing here changes server-rendered HTML
 * before React has hydrated it (an earlier global script did, and React reported a hydration mismatch):
 * - the sheen pauses when its panel is off screen (`data-offscreen`, set through React state, one IntersectionObserver);
 * - the glare follows the pointer over the panel (--mx, --my and --glare, written on the glare layer itself): pointermove
 *   on a mouse, press on touch; at most one write per frame, no loop. Under reduced motion neither is attached (the CSS
 *   hides both layers).
 */
export function MetalLayers() {
  const glare = useRef<HTMLSpanElement>(null);
  const reduced = usePrefersReducedMotion();
  const [offscreen, setOffscreen] = useState(false);

  useEffect(() => {
    const layer = glare.current;
    const panel = layer?.parentElement;
    if (!layer || !panel || reduced) return undefined;
    let frame = 0;
    let point: { x: number; y: number } | null = null;
    const apply = () => {
      frame = 0;
      if (!point) return;
      const rect = panel.getBoundingClientRect();
      layer.style.setProperty("--mx", `${Math.round(point.x - rect.left)}px`);
      layer.style.setProperty("--my", `${Math.round(point.y - rect.top)}px`);
      layer.style.setProperty("--glare", "1");
      point = null;
    };
    const aim = (e: PointerEvent) => {
      point = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || e.pointerType === "pen") aim(e);
    };
    const off = () => {
      point = null;
      layer.style.setProperty("--glare", "0");
    };
    panel.addEventListener("pointermove", onMove, { passive: true });
    panel.addEventListener("pointerdown", aim, { passive: true });
    panel.addEventListener("pointerleave", off);
    panel.addEventListener("pointerup", off);
    panel.addEventListener("pointercancel", off);

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver((list) => setOffscreen(!list[list.length - 1].isIntersecting));
      io.observe(panel);
    }
    return () => {
      cancelAnimationFrame(frame);
      panel.removeEventListener("pointermove", onMove);
      panel.removeEventListener("pointerdown", aim);
      panel.removeEventListener("pointerleave", off);
      panel.removeEventListener("pointerup", off);
      panel.removeEventListener("pointercancel", off);
      io?.disconnect();
    };
  }, [reduced]);

  return (
    <>
      <span aria-hidden="true" className="metal-sheen" data-offscreen={offscreen ? "" : undefined} />
      <span aria-hidden="true" ref={glare} className="metal-glare" />
    </>
  );
}

/**
 * A CSS-only metal block (DESIGN.md 9.13): dark brushed graphite with a bevelled edge, a slow sheen and a pointer glare.
 * No WebGL. Keeps the cut corners (`cut` is "md" or "lg"). Text sits directly on it (the brightest it can get is computed
 * and tested). `--i` offsets the sheen so panels do not all sweep together.
 */
export function MetalPanel({ children, className, cut = "md", index = 0 }: { children: ReactNode; className?: string; cut?: "md" | "lg"; index?: number }) {
  return (
    <div className={cn("metal-panel", cut === "lg" ? "cut-lg" : "cut-md", className)} style={{ "--i": index } as React.CSSProperties}>
      <MetalLayers />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
