"use client";

import { useEffect, type RefObject } from "react";

/**
 * Soft parallax for the glass bubbles: writes --px and --py (about -1 to 1) on the container, which each bubble
 * multiplies by its own depth. Scroll always drives it; the pointer only on a mouse. Nothing runs under reduced motion,
 * while the page is hidden, or while the container is off screen. Transform-only, one rAF per change.
 */
export function useParallax(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    const mouse = window.matchMedia?.("(pointer: fine)").matches ?? false;
    let raf = 0;
    let visible = true;
    let pointerX = 0;
    let pointerY = 0;

    const apply = () => {
      raf = 0;
      if (!visible || document.hidden) return;
      const rect = el.getBoundingClientRect();
      const scroll = Math.max(-1, Math.min(1, -rect.top / Math.max(1, rect.height)));
      el.style.setProperty("--px", pointerX.toFixed(3));
      el.style.setProperty("--py", (scroll * -1.5 + pointerY).toFixed(3));
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onMove = (e: PointerEvent) => {
      pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
      schedule();
    };
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((l) => {
      visible = l.some((x) => x.isIntersecting);
      if (visible) schedule();
    });
    io?.observe(el);
    window.addEventListener("scroll", schedule, { passive: true });
    if (mouse) window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [ref]);
}
