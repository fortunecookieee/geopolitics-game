"use client";

import { PixelBadgeIcon } from "@/components/PixelBadgeIcon";
import PixelCard from "@/components/vendor/PixelCard";
import "./StepCard.css";

/** The pixel numerals 1 to 3, in the same string-grid style as the footer's pixel icons ("#" = pixel). Seven rows of seven. */
export const NUMERALS: Record<1 | 2 | 3, readonly string[]> = {
  1: ["..###..", "...##..", "...##..", "...##..", "...##..", "...##..", ".######"],
  2: [".#####.", "##...##", ".....##", "...###.", "..##...", ".##....", "#######"],
  3: [".#####.", "##...##", ".....##", "..####.", ".....##", "##...##", ".#####."],
};

/** The green pixel palette, from our tokens (the vendor works the colours out for the canvas). */
const PALETTE = ["var(--phosphor)", "color-mix(in srgb, var(--phosphor) 70%, var(--bg))", "color-mix(in srgb, var(--phosphor) 45%, var(--bg))"];

/**
 * One "How it works" step (DESIGN.md 9.32): the vendored React Bits PixelCard with our settings (square green pixels, size 3, gap 6,
 * hover, an intro when it scrolls into view, a click ripple, opacity 0.35, fade 0.7), on our dark panel colour with cut corners. The
 * content is a pixel numeral, a mono title and two lines of near-white text; the pixels fade out toward the middle so it stays readable.
 * The card is not a tab stop (noFocus) and is decoration around its text. Under reduced motion the pixels are one still frame.
 */
export function StepCard({ n, title, children, introDelay }: { n: 1 | 2 | 3; title: string; children: React.ReactNode; introDelay: number }) {
  return (
    <PixelCard
      className="step-card"
      colors={PALETTE}
      glowColor="var(--phosphor)"
      shape="square"
      gap={6}
      pixelSize={3}
      opacity={0.35}
      fade={0.7}
      trigger="hover"
      clickPulse
      intro
      introDelay={introDelay}
      noFocus
      radius={0}
    >
      <div className="flex flex-col gap-3">
        <span className="text-phosphor">
          <PixelBadgeIcon grid={NUMERALS[n]} className="size-10 md:size-10" />
        </span>
        <h3 className="font-mono text-base font-medium uppercase tracking-[0.08em] text-text">{title}</h3>
        <p className="text-text">{children}</p>
      </div>
    </PixelCard>
  );
}
