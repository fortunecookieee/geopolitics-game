"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { GradientBackdrop } from "@/components/GradientBackdrop";
import { Cursor } from "@/components/hud/Cursor";
import { HudPanel } from "@/components/hud/HudPanel";
import { StatusLine } from "@/components/hud/StatusLine";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { ChromeOrb } from "./ChromeOrb";

/** Landing hero: Gradient ASCII backdrop (it also hides the page texture here), glowing title, boxed choices, chrome orb. */
export function LandingHero() {
  const { state } = useAuth();
  const signedIn = state.status === "signedIn";
  const session =
    state.status === "loading" ? { word: "CHECKING", state: "working" as const } : signedIn ? { word: "SIGNED IN", state: "ok" as const } : { word: "GUEST", state: "ok" as const };

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b border-line-strong">
      <GradientBackdrop />
      <div className="mx-auto grid max-w-[1280px] items-center gap-8 px-4 py-12 md:grid-cols-[1.3fr_1fr] md:px-6 md:py-20 lg:px-8">
        <div>
          <p className="t-h3 mb-4 text-ice">GeoDominion · war room</p>
          <h1 id="hero-title" className="t-display glow-title text-balance break-words text-text">
            Ten nations. One <span className="hl-lime">world.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-text">
            Pick a country, face nine rivals and conquer all ten. Every battle, every dice roll and every AI decision is on
            the record.
          </p>
          <div className="mt-8 flex max-w-sm flex-col gap-3">
            {signedIn ? null : (
              <TerminalChoice href="/login" primary>
                Log in
              </TerminalChoice>
            )}
            <TerminalChoice href="#how-it-works">How it works</TerminalChoice>
          </div>
          <p className="t-small mt-6 font-mono uppercase tracking-[0.08em] text-muted-foreground">
            &gt; Awaiting orders
            <Cursor />
          </p>
        </div>
        <HudPanel label="[ 00 ] Briefing" status={<StatusLine system="Session" word={session.word} state={session.state} />}>
          <ChromeOrb className="mx-auto mb-5 size-24 md:size-36" />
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
    </section>
  );
}
