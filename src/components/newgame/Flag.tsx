"use client";

import { useState } from "react";

/** A country's flag from public/flags, or a small box with the first three letters of its name if the file will not load. */
export function Flag({ code, name }: { code: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const box = "flex h-6 w-8 shrink-0 items-center justify-center bg-surface-3";
  if (failed) {
    return (
      <span aria-hidden="true" data-testid="flag-fallback" className={`${box} font-mono text-[10px] uppercase text-muted-foreground`}>
        {name.slice(0, 3)}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`${box} overflow-hidden`}>
      {/* A plain image: the flags are static SVG files we ship, so there is nothing for next/image to optimise. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/flags/${code.toLowerCase()}.svg`} alt="" width={32} height={24} loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} />
    </span>
  );
}
