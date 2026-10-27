"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "cn";

/**
 * A text link in the header (DESIGN.md 9.8b): 14px mono uppercase, 0.08em spacing, normal weight, near-white on the
 * black bar (16:1), a click area of at least 44x44px. Hover and keyboard focus show a green underline plus the neon
 * glow (`cut-host`, which also draws the grey 2px focus ring); the current page has the same green underline and
 * aria-current="page".
 */
export const headerText =
  "inline-flex min-h-11 min-w-11 items-center justify-center px-3 font-mono text-sm font-normal uppercase tracking-[0.08em] text-text outline-none decoration-phosphor decoration-2 underline-offset-[6px] hover:underline focus-visible:underline aria-[current=page]:underline";

export function HeaderLink({
  className,
  current,
  children,
  ...props
}: Omit<ComponentProps<typeof Link>, "children"> & { current?: boolean; children: ReactNode }) {
  return (
    <span className="cut-host">
      <Link {...props} aria-current={current ? "page" : undefined} className={cn(headerText, className)}>
        {children}
      </Link>
    </span>
  );
}
