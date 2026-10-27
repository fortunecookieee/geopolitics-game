"use client";

import { useRef, type ReactNode } from "react";
import ReflectiveCard from "@/components/ReflectiveCard";
import { useCanvasTurn } from "@/components/useCanvasTurn";
import { useNarrowScreen, usePrefersReducedMotion } from "@/components/webgl";
import { StatusLine } from "@/components/hud/StatusLine";

/**
 * The metal card inside the "Start a campaign" block (DESIGN.md 9.9), built on the React Bits ReflectiveCard.
 * The props are the owner's usage example (tint, metalness, roughness, blur, shine, glare; no webcam, no video). Our
 * changes: square corners (radius 0, then cut by `campaign-card` in globals.css), the page's own greys instead of the
 * vendor's graphite, and the card's text on a dark plate so it stays readable when the light band sweeps across.
 *
 * The card only draws while it moves (its intro, a tilt, the cursor glare): it stops when hidden or off screen, and is
 * still under reduced motion. It takes part in the one-canvas-at-a-time rule: when another canvas has the turn, it
 * stops tilting and glaring, so it holds still.
 */
export function CampaignCard({ children }: { children: ReactNode }) {
  const reduced = usePrefersReducedMotion();
  const narrow = useNarrowScreen();
  const ref = useRef<HTMLDivElement>(null);
  const myTurn = useCanvasTurn(ref, !reduced);
  const live = !reduced && myTurn;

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
        glare={live ? 0.5 : 0}
        enableTilt={live}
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
