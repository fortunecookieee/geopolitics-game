"use client";

import { usePathname } from "next/navigation";
import { AuthNav } from "@/components/auth/AuthNav";
import { HomeLogo } from "@/components/HomeLogo";
import { SoundToggle } from "@/components/SoundToggle";

/**
 * The sticky header on every page (DESIGN.md 9.8b). Desktop, one row of at least 56px: GEODOMINION (home) on the left;
 * SOUND: ON/OFF, LOG IN and SIGN UP (or the signed-in strip) on the right, 16px apart. Phones (owner decision: two rows,
 * since one row does not fit at 360px): GEODOMINION and SOUND on top, LOG IN and SIGN UP side by side below.
 *
 * There is no HOW IT WORKS link here (owner, 2026-10-27): the landing hero and the footer have it. With it gone the phone
 * MENU panel would have held only SOUND, so SOUND sits in the top row instead and the panel was removed; when My games
 * and New game arrive (8.3, 8.4) a menu can come back (git history has the old one, with Esc, outside tap and focus trap).
 * It is one bar across the whole page (DESIGN.md 9.29): the bar is solid dark (`--surface-1`, fully opaque, no blur, so the page never shows through it and nothing repaints behind it while scrolling) and spans the full width with a thin bottom border, and the row inside
 * uses the same centred 1280px container and side padding as every page's content, so the logo lines up with the content's left edge
 * and the account strip with its right edge. Still sticky (top 0). `--header-h` (globals.css)
 * is its height, used as scroll padding so a section scrolled to (#how-it-works) is not hidden under it.
 */
export function SiteHeader() {
  // On the game board a phone gets a single short row (wordmark, SOUND, one small account control, at most 64px tall).
  const compact = usePathname().startsWith("/games/");
  return (
    <header id="top" className="header-bar scanlines sticky top-0 z-40 w-full">
      <div className={`relative mx-auto flex max-w-[1280px] items-center gap-x-4 gap-y-2 px-4 py-2 md:min-h-14 md:flex-nowrap md:px-6 md:py-1.5 lg:px-8 ${compact ? "flex-nowrap" : "flex-wrap"}`}>
        <HomeLogo />
        <nav aria-label="Main" className={`flex items-center gap-4 ${compact ? "ml-auto" : "ml-auto"}`}>
          <SoundToggle />
        </nav>
        <div className={compact ? "md:basis-auto" : "basis-full md:basis-auto"}>
          <AuthNav compactOnPhone={compact} />
        </div>
      </div>
    </header>
  );
}
