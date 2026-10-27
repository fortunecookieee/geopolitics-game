"use client";

import { usePathname } from "next/navigation";
import { AuthNav } from "@/components/auth/AuthNav";
import { HeaderLink } from "@/components/header/HeaderLink";
import { PhoneMenu } from "@/components/header/PhoneMenu";
import { HomeLogo } from "@/components/HomeLogo";
import { SoundToggle } from "@/components/SoundToggle";

/**
 * The sticky header on every page (DESIGN.md 9.8b). Desktop, one row of at least 56px: GEODOMINION (home) on the left;
 * HOW IT WORKS, SOUND: ON/OFF, LOG IN and SIGN UP (or the signed-in strip) on the right, 16px apart. Phones (owner
 * decision: two rows, since one row does not fit at 360px): GEODOMINION and MENU on top, LOG IN and SIGN UP side by side
 * below; HOW IT WORKS and SOUND are in the menu. The header's height is `--header-h` (globals.css), used as scroll
 * padding so a section scrolled to is not hidden under it.
 */
export function SiteHeader() {
  const pathname = usePathname();

  // On the landing page HOW IT WORKS scrolls to the section; elsewhere it is a normal link to /#how-it-works.
  const howItWorks = (e: React.MouseEvent) => {
    if (pathname !== "/") return;
    const target = document.getElementById("how-it-works");
    if (!target) return;
    e.preventDefault();
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    window.history.replaceState(null, "", "#how-it-works");
  };

  return (
    <header id="top" className="scanlines sticky top-0 z-40 border-b border-line-strong bg-surface-1">
      <div className="relative mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 md:min-h-14 md:flex-nowrap md:px-6 md:py-1.5 lg:px-8">
        <HomeLogo />
        <nav aria-label="Main" className="ml-auto hidden items-center gap-4 md:flex">
          <HeaderLink href="/#how-it-works" onClick={howItWorks}>
            How it works
          </HeaderLink>
          <SoundToggle />
        </nav>
        <div className="ml-auto md:hidden">
          <PhoneMenu onHowItWorks={howItWorks} />
        </div>
        <div className="basis-full md:basis-auto">
          <AuthNav />
        </div>
      </div>
    </header>
  );
}
