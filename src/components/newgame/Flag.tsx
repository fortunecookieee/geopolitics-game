"use client";

import { useState } from "react";
import { cn } from "cn";

/**
 * A country's flag from public/flags in a small cut-corner frame, with a slight grade (a touch less saturated and bright,
 * a touch more contrast) so the flags sit on the dark theme without turning garish; never enough to change what a flag
 * looks like. If the file will not load, a small box with the first three letters of the name. `className` can set the size.
 */
export function Flag({ code, name, className }: { code: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const box = cn("cut-sm flex h-6 w-8 shrink-0 items-center justify-center overflow-hidden [--cut-border:var(--line-strong)] [--cut-fill:var(--surface-3)] [--cut:4px]", className);
  if (failed) {
    return (
      <span aria-hidden="true" data-testid="flag-fallback" className={`${box} font-mono text-[10px] uppercase text-muted-foreground`}>
        {name.slice(0, 3)}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={box}>
      {/* A plain image: the flags are static SVG files we ship, so there is nothing for next/image to optimise. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/flags/${code.toLowerCase()}.svg`} alt="" width={32} height={24} loading="lazy" className="h-full w-full object-cover contrast-[1.06] saturate-[0.88] brightness-[0.95]" onError={() => setFailed(true)} />
    </span>
  );
}
