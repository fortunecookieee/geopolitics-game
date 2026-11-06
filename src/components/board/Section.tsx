"use client";

import type { ReactNode } from "react";
import { HudPanel } from "@/components/hud/HudPanel";
import { useBelowComputer, useNarrowScreen } from "@/components/webgl";
import { useCompact } from "./useCompact";

/** A board panel. On a phone it is a collapsed section (a details element with a 44px summary); elsewhere a normal metal panel. */
export function Section({ label, index, children, collapsedOnPhone, flatOnPhone, foldBelow700 }: { label: string; index: number; children: ReactNode; collapsedOnPhone?: boolean; flatOnPhone?: boolean; foldBelow700?: boolean }) {
  const narrowScreen = useNarrowScreen();
  const belowComputer = useBelowComputer();
  const narrow = foldBelow700 ? belowComputer : narrowScreen; // foldBelow700: the commentary folds only where it is a plain panel (under 700px), never where it is the retro computer
  const compact = useCompact();
  if (compact && flatOnPhone) {
    // the sticky action bar: no cut tag to clip, just a small label above the content
    return (
      <section aria-label={label.replace(/^\[ \d+ \] /, "")}>
        <p className="t-micro mb-2 uppercase tracking-[0.08em] text-orange">{label}</p>
        {children}
      </section>
    );
  }
  if (narrow && collapsedOnPhone) {
    return (
      <details className="border border-line-strong bg-surface-1">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 font-mono text-sm uppercase tracking-[0.08em] text-orange">{label}</summary>
        <div className="p-3 pt-0">{children}</div>
      </details>
    );
  }
  return (
    <HudPanel label={label} metal index={index} className="h-full min-w-0 [--tag:var(--orange)] tag-glow">
      {children}
    </HudPanel>
  );
}
