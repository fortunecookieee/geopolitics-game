"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { GradientBackdrop } from "@/components/GradientBackdrop";
import { HudPanel } from "@/components/hud/HudPanel";
import { StatusLine } from "@/components/hud/StatusLine";
import { ButtonLink } from "@/components/ui/button";
import { ChromeCluster } from "./ChromeCluster";

/**
 * Landing hero (Y2K gloss zone, DESIGN.md 9.7): quiet icy Gradient ASCII backdrop (it also hides the page texture here),
 * chrome-gradient title, glossy buttons, a large chrome blob cluster and a frosted briefing panel.
 */
export function LandingHero() {
  const { state } = useAuth();
  const signedIn = state.status === "signedIn";
  const session =
    state.status === "loading" ? { word: "CHECKING", state: "working" as const } : signedIn ? { word: "SIGNED IN", state: "ok" as const } : { word: "GUEST", state: "ok" as const };

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b border-line-strong">
      <GradientBackdrop />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [background:radial-gradient(55%_75%_at_78%_42%,rgb(143_211_255/0.22),transparent_70%),radial-gradient(40%_50%_at_8%_95%,rgb(220_227_236/0.1),transparent_70%)]"
      />
      <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 py-12 md:grid-cols-[1.05fr_1fr] md:px-6 md:py-20 lg:px-8">
        <div>
          <p className="t-h3 mb-4 text-ice">GeoDominion · world conquest</p>
          <h1 id="hero-title" className="t-display y2k-title text-balance break-words">
            Ten nations. One <span className="hl-lime">world.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-text">
            Pick a country, face nine rivals and conquer all ten. Every battle, every dice roll and every AI decision is on
            the record.
          </p>
          <div className="mt-8 flex max-w-md flex-col gap-3 sm:flex-row">
            {signedIn ? null : (
              <ButtonLink href="/login" variant="gloss" size="lg">
                Log in
              </ButtonLink>
            )}
            <ButtonLink href="#how-it-works" variant={signedIn ? "gloss" : "secondary"} size="lg">
              How it works
            </ButtonLink>
          </div>
        </div>
        <div className="relative flex flex-col items-center">
          <ChromeCluster className="h-auto w-full max-w-[340px] md:max-w-[600px]" />
          <div className="mt-4 w-full max-w-xs md:absolute md:-bottom-6 md:right-0 md:mt-0">
            <HudPanel glass label="[ 00 ] Briefing" status={<StatusLine system="Session" word={session.word} state={session.state} />}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 font-mono text-sm uppercase tracking-[0.06em]">
                <dt className="text-muted-foreground">Nations</dt>
                <dd className="text-right text-text">10</dd>
                <dt className="text-muted-foreground">Players</dt>
                <dd className="text-right text-text">1 human, 9 AI</dd>
                <dt className="text-muted-foreground">Goal</dt>
                <dd className="text-right text-lime">Hold all ten</dd>
              </dl>
            </HudPanel>
          </div>
        </div>
      </div>
    </section>
  );
}
