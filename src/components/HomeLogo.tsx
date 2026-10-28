"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GlobeMark } from "@/components/GlobeMark";

/**
 * The header's GEODOMINION name is the way home (DESIGN.md 9.8b): a real link to "/", named "GeoDominion, home", with the
 * same grey focus ring and neon hover as the other header links (both from `cut-host`). On the landing page it scrolls
 * to the top instead of navigating, so the page (and its once-per-session boot screen) is not reloaded.
 */
export function HomeLogo() {
  const pathname = usePathname();
  return (
    <span className="cut-host [--glow:var(--phosphor)]">
      <Link
        href="/"
        aria-label="GeoDominion, home"
        aria-current={pathname === "/" ? "page" : undefined}
        onClick={(e) => {
          if (pathname !== "/") return;
          e.preventDefault();
          const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
          window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
        }}
        className="inline-flex min-h-11 items-center gap-2 font-display text-2xl uppercase leading-none tracking-wide text-phosphor outline-none decoration-phosphor decoration-2 underline-offset-[6px] [text-shadow:0_0_10px_color-mix(in_srgb,var(--phosphor)_60%,transparent)] hover:underline focus-visible:underline sm:text-3xl"
      >
        <GlobeMark />
        GeoDominion
      </Link>
    </span>
  );
}
