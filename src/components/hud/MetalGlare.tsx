"use client";

import { useEffect } from "react";
import { usePrefersReducedMotion } from "@/components/webgl";

/**
 * Makes the metal panels' glare follow the pointer (DESIGN.md 9.13). One passive listener for the whole page, no loop:
 * on a mouse the glare follows pointermove over a `.metal-panel`; on touch it appears while a finger presses. It writes
 * --mx and --my (pixels inside the panel) and --glare (0 or 1), at most once per frame. It also marks panels that are off
 * screen (`data-offscreen`, via one IntersectionObserver) so their sheen pauses. Under reduced motion it does nothing
 * (the CSS hides the sheen and glare). Renders nothing.
 */
export function MetalGlare() {
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) return undefined;
    let current: HTMLElement | null = null;
    let frame = 0;
    let pending: { x: number; y: number; el: HTMLElement } | null = null;
    const clear = () => {
      current?.style.setProperty("--glare", "0");
      current = null;
    };
    const apply = () => {
      frame = 0;
      if (!pending) return;
      const { x, y, el } = pending;
      pending = null;
      if (el !== current) {
        clear();
        current = el;
      }
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${Math.round(x - rect.left)}px`);
      el.style.setProperty("--my", `${Math.round(y - rect.top)}px`);
      el.style.setProperty("--glare", "1");
    };
    const onPoint = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(".metal-panel");
      if (!el) {
        if (current) clear();
        return;
      }
      pending = { x: e.clientX, y: e.clientY, el };
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onEnd = () => {
      pending = null;
      clear();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || e.pointerType === "pen") onPoint(e);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerdown", onPoint, { passive: true });
    document.addEventListener("pointerup", onEnd, { passive: true });
    document.addEventListener("pointercancel", onEnd, { passive: true });
    document.documentElement.addEventListener("pointerleave", onEnd);

    // Pause the sheen of panels that are off screen.
    const seen = new WeakSet<Element>();
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver((list) => {
        for (const entry of list) {
          if (entry.isIntersecting) entry.target.removeAttribute("data-offscreen");
          else entry.target.setAttribute("data-offscreen", "");
        }
      });
    }
    const scan = () => {
      document.querySelectorAll(".metal-panel").forEach((el) => {
        if (!seen.has(el)) {
          seen.add(el);
          io?.observe(el);
        }
      });
    };
    scan();
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(scan) : null;
    mo?.observe(document.body, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onPoint);
      document.removeEventListener("pointerup", onEnd);
      document.removeEventListener("pointercancel", onEnd);
      document.documentElement.removeEventListener("pointerleave", onEnd);
      io?.disconnect();
      mo?.disconnect();
      clear();
    };
  }, [reduced]);

  return null;
}
