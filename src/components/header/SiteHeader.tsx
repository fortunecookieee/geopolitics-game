"use client";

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
 * The header's height is `--header-h` (globals.css), used as scroll padding so a section scrolled to is not hidden.
 */
export function SiteHeader() {
  return (
    <header id="top" className="scanlines sticky top-0 z-40 border-b border-line-strong bg-surface-1">
      <div className="relative mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 md:min-h-14 md:flex-nowrap md:px-6 md:py-1.5 lg:px-8">
        <HomeLogo />
        <nav aria-label="Main" className="ml-auto flex items-center gap-4">
          <SoundToggle />
        </nav>
        <div className="basis-full md:basis-auto">
          <AuthNav />
        </div>
      </div>
    </header>
  );
}
