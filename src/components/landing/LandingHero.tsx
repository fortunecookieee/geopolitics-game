"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Cursor } from "@/components/hud/Cursor";
import { ButtonLink } from "@/components/ui/button";
import { LandingGlobe } from "./LandingGlobe";
import { HeroStrip } from "./HeroStrip";
import { LabelChip } from "./LabelChip";
import { StartButton } from "./StartButton";

/**
 * Landing hero (DESIGN.md 9.7, 9.30): the page's Dither background (BackgroundDither, fixed behind the whole page) shows through and
 * the text sits straight on it, with no box. A soft left-side gradient (`hero-shade`) darkens the dither behind the words so near-white
 * text keeps its contrast (a test computes the worst case). Left: an eyebrow, the headline in three lines (the last one green), a
 * tagline and two buttons: the one orange primary (StartButton) and an outlined "How it works". Right: the neon globe (LandingGlobe).
 * Under both, two small framed boxes (HeroStrip). The primary goes to /new-game when signed in and to the sign-up page otherwise.
 */
export function LandingHero() {
  const { state } = useAuth();
  const start = state.status === "signedIn" ? "/new-game" : "/signup";

  return (
    <section aria-labelledby="hero-title" className="hero-shade scanlines relative isolate overflow-hidden">
      <div className="mx-auto grid max-w-[1280px] items-center gap-8 px-4 pt-12 md:grid-cols-[1.1fr_1fr] md:gap-10 md:px-6 md:pt-20 lg:px-8">
        <div>
          <LabelChip className="mb-4">GeoDominion · world conquest</LabelChip>
          <h1 id="hero-title" className="t-display glow-title text-balance break-words text-text md:!text-[4.7rem]">
            <span className="block">Ten nations.</span>
            <span className="block">One world.</span>
            <span className="hl-phosphor block">One winner.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-text">
            Choose your nation, build your military strength and compete against nine rivals in a battle for global domination. Every country has a
            population.
            <strong className="mt-1 block font-semibold">Every decision has consequences.</strong>
          </p>
          <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <StartButton href={start}>&gt; Start a campaign</StartButton>
            <ButtonLink href="#how-it-works" variant="secondary" size="lg" className="[--cut-fill:color-mix(in_srgb,var(--bg)_72%,transparent)]">
              How it works
            </ButtonLink>
          </div>
          <p className="t-small mt-6 font-mono uppercase tracking-[0.08em] text-text">
            &gt; Awaiting orders
            <Cursor />
          </p>
        </div>
        <div className="mx-auto w-full max-w-md md:max-w-none">
          <LandingGlobe />
        </div>
      </div>
      <HeroStrip />
    </section>
  );
}
