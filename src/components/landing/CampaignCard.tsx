"use client";

import { useEffect, useRef, type ReactNode } from "react";
import ReflectiveCard from "@/components/ReflectiveCard";
import { useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";
import { StatusLine } from "@/components/hud/StatusLine";

/**
 * The metal card inside the "Start a campaign" block (DESIGN.md 9.9), built on the React Bits ReflectiveCard.
 * The props are the owner's usage example (tint, metalness, roughness, blur, shine, glare; no webcam, no video). Our
 * changes: square corners (radius 0, then cut by `campaign-card` in globals.css), the page's own greys instead of the
 * vendor's graphite, and the card's text on a dark plate so it stays readable when light crosses it.
 *
 * Motion: a slow shine drifts across it (about 6 seconds a pass). That is CSS (`campaign-card` in globals.css: one band,
 * transform only), not WebGL, so it is not a heavy animation; it pauses when the card is off screen (`data-offscreen`,
 * set here) or the tab is hidden, and is removed under reduced motion. The WebGL surface only draws while the visitor
 * moves it: a tilt and glare that follow the mouse, and a short tilt while a finger presses on a touch screen. Under
 * reduced motion it is one still frame.
 */
export function CampaignCard({ children }: { children: ReactNode }) {
  const reduced = usePrefersReducedMotion();
  const narrow = useNarrowScreen();
  const ref = useRef<HTMLDivElement>(null);

  // The shine runs only while the card is on screen.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    el.setAttribute("data-offscreen", "");
    const observer = new IntersectionObserver((list) => {
      if (list[list.length - 1].isIntersecting) el.removeAttribute("data-offscreen");
      else el.setAttribute("data-offscreen", "");
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} data-testid="campaign-card" data-motion={reduced ? "still" : "animated"} className="campaign-card w-full max-w-[340px]">
      <ReflectiveCard
        theme="dark"
        webcam={false}
        tint="#ffffff"
        metalness={1}
        roughness={0.3}
        blurStrength={6}
        shine={1}
        glare={reduced ? 0 : 0.5}
        enableTilt={!reduced}
        intro={!reduced}
        radius={0}
        width="100%"
        height={260}
        dpr={narrow ? 1.5 : undefined}
        style={
          {
            "--rc-base": "var(--surface-1)",
            "--rc-ink": "var(--text)",
            "--rc-muted": "var(--muted)",
            "--rc-rim": "var(--line-strong)",
            "--rc-rim-highlight": "color-mix(in srgb, var(--grey) 20%, transparent)",
          } as React.CSSProperties
        }
      >
        <div className="flex h-full flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="t-micro font-mono uppercase tracking-[0.08em] text-muted-foreground">Mission 01</span>
            <StatusLine system="Campaign" word="Open" />
          </div>
          <div className="cut-md p-4 [--cut-border:var(--line-strong)] [--cut-fill:color-mix(in_srgb,var(--surface-1)_85%,transparent)]">
            <p className="t-micro mb-3 font-mono uppercase tracking-[0.08em] text-muted-foreground">10 nations · 1 winner</p>
            {children}
          </div>
        </div>
      </ReflectiveCard>
    </div>
  );
}
