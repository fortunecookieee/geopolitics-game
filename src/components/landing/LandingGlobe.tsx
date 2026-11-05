"use client";

import { NeonGlobe, NeonStill } from "@/components/globe/NeonGlobe";
import { centreOn } from "@/lib/globe/math";

/** Where the landing globe first looks (Africa and Europe) and how fast it turns by itself: one turn every 40 seconds. */
const START = centreOn(20, 20);
export const LANDING_DRIFT_DEG_PER_S = 9;

/**
 * The landing hero's globe (DESIGN.md 9.36): the same NeonGlobe as the game screen, without markers or attacks, turning by itself and
 * draggable. The server renders the still SVG first; if the canvas cannot be used, or under reduced motion, it stays a still picture.
 */
export function LandingGlobe({ className }: { className?: string }) {
  return (
    <div data-testid="landing-globe" aria-hidden="true" className={className}>
      <NeonGlobe startView={START} driftDegPerS={LANDING_DRIFT_DEG_PER_S} still={<NeonStill view={START} />} className="w-full" />
    </div>
  );
}
