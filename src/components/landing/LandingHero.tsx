"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { GradientBackdrop } from "@/components/GradientBackdrop";
import { HudPanel } from "@/components/hud/HudPanel";
import { StatusLine } from "@/components/hud/StatusLine";
import { ButtonLink } from "@/components/ui/button";
import { GlassBubbles } from "./GlassBubbles";

/**
 * Landing hero (light Y2K gloss zone, DESIGN.md 9.7): sky gradient with the Gradient ASCII backdrop, large drifting
 * glass bubbles, clouds along the bottom, and the text on a soft light glass panel so contrast never depends on the
 * backdrop. Navy chrome headline, glossy blue buttons, frosted briefing panel.
 */
export function LandingHero() {
  const { state } = useAuth();
  const signedIn = state.status === "signedIn";
  const session =
    state.status === "loading" ? { word: "CHECKING", state: "working" as const } : signedIn ? { word: "SIGNED IN", state: "ok" as const } : { word: "GUEST", state: "ok" as const };

  return (
    <section aria-labelledby="hero-title" className="y2k-light relative isolate overflow-hidden">
      <GradientBackdrop />
      <GlassBubbles />
      <div aria-hidden="true" className="y2k-cloud pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-32 md:h-44" />
      <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 pb-28 pt-12 md:grid-cols-[1.45fr_1fr] md:px-6 md:pb-40 md:pt-20 lg:px-8">
        <div className="cut-lg y2k-glass p-6 md:p-10">
          <p className="t-h3 mb-4 text-navy-soft">GeoDominion · world conquest</p>
          <h1 id="hero-title" className="t-display y2k-title text-balance break-words">
            Ten nations. One <span className="y2k-mark cut-sm">world.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-navy">
            Pick a country, face nine rivals and conquer all ten. Every battle, every dice roll and every AI decision is on
            the record.
          </p>
          <div className="mt-8 flex max-w-md flex-col gap-3 sm:flex-row">
            {signedIn ? null : (
              <ButtonLink href="/login" variant="gloss" size="lg">
                Log in
              </ButtonLink>
            )}
            <ButtonLink href="#how-it-works" variant="gloss" size="lg">
              How it works
            </ButtonLink>
          </div>
        </div>
        <div className="flex justify-center md:justify-end">
          <div className="w-full max-w-xs">
            <HudPanel glass label="[ 00 ] Briefing" status={<StatusLine system="Session" word={session.word} state={session.state} onLight />}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 font-mono text-sm uppercase tracking-[0.06em]">
                <dt className="text-muted-foreground">Nations</dt>
                <dd className="text-right text-text">10</dd>
                <dt className="text-muted-foreground">Players</dt>
                <dd className="text-right text-text">1 human, 9 AI</dd>
                <dt className="text-muted-foreground">Goal</dt>
                <dd className="text-right font-semibold text-text">Hold all ten</dd>
              </dl>
            </HudPanel>
          </div>
        </div>
      </div>
    </section>
  );
}
