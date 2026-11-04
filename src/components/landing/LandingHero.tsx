"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Cursor } from "@/components/hud/Cursor";
import { MetalPanel } from "@/components/hud/MetalPanel";
import { ButtonLink } from "@/components/ui/button";
import { HeroGlobe } from "./HeroGlobe";
import { HeroStrip } from "./HeroStrip";
import { LabelChip } from "./LabelChip";

/**
 * Landing hero (DESIGN.md 9.7, 9.28): the page's Dither background (BackgroundDither, fixed behind the whole page) shows through.
 * Left: the text on a metal panel (MetalPanel, DESIGN.md 9.13: opaque graphite, so contrast never depends on the background),
 * with a small eyebrow, the headline, a two-line tagline and two buttons: the one orange primary (the only orange on the hero) and an
 * outlined "How it works". Right: a large glowing globe (HeroGlobe). Under both, the row of three framed boxes (HeroStrip).
 * The primary goes to /new-game when signed in and to the sign-up page otherwise; nothing about accounts or games changes.
 */
export function LandingHero() {
  const { state } = useAuth();
  const start = state.status === "signedIn" ? "/new-game" : "/signup";

  return (
    <section aria-labelledby="hero-title" className="scanlines relative isolate overflow-hidden">
      <div className="mx-auto grid max-w-[1280px] items-center gap-8 px-4 pt-12 md:grid-cols-[1.1fr_1fr] md:gap-10 md:px-6 md:pt-20 lg:px-8">
        <MetalPanel cut="lg" className="p-6 md:p-10">
          <LabelChip className="mb-4">GeoDominion · world conquest</LabelChip>
          <h1 id="hero-title" className="t-display glow-title text-balance break-words text-text">
            Ten nations. One <span className="hl-phosphor">world.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-text">
            Pick a country, face nine rivals and conquer all ten.
            <br />
            Every battle, every dice roll and every AI decision is on the record.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={start} variant="attack" size="lg">
              &gt; Start a campaign
            </ButtonLink>
            <ButtonLink href="#how-it-works" variant="secondary" size="lg">
              How it works
            </ButtonLink>
          </div>
          <p className="t-small mt-6 font-mono uppercase tracking-[0.08em] text-muted-foreground">
            &gt; Awaiting orders
            <Cursor />
          </p>
        </MetalPanel>
        <div className="mx-auto w-full max-w-md md:max-w-none">
          <HeroGlobe />
        </div>
      </div>
      <HeroStrip />
    </section>
  );
}
