"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Cursor } from "@/components/hud/Cursor";
import { HudPanel } from "@/components/hud/HudPanel";
import { StatusLine } from "@/components/hud/StatusLine";
import { TerminalChoice } from "@/components/hud/TerminalChoice";

/**
 * Landing hero (DESIGN.md 9.7): the page's Dither background (BackgroundDither, fixed behind the whole page) shows through.
 * There is no hero vignette any more (it made a visible seam where the hero ended). The text sits on a dark plate (97%
 * --surface-1) so contrast never depends on the background. Amber for the eyebrow and the labels (the owner's 03 terminal
 * reference); the title and body copy in the warm off-white, with one green highlighted word, one boxed green `>` choice (the header
 * already has the account links), a blinking cursor.
 */
export function LandingHero() {
  const { state } = useAuth();
  const session =
    state.status === "loading" ? { word: "CHECKING", state: "working" as const } : state.status === "signedIn" ? { word: "SIGNED IN", state: "ok" as const } : { word: "GUEST", state: "ok" as const };

  return (
    <section aria-labelledby="hero-title" className="scanlines relative isolate overflow-hidden">
      <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 py-12 md:grid-cols-[1.5fr_1fr] md:px-6 md:py-20 lg:px-8">
        <div className="cut-lg p-6 [--cut-fill:color-mix(in_srgb,var(--surface-1)_97%,transparent)] md:p-10">
          <p className="t-h3 mb-4 text-orange">GeoDominion · world conquest</p>
          <h1 id="hero-title" className="t-display glow-title text-balance break-words text-text">
            Ten nations. One <span className="hl-phosphor">world.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-text">
            Pick a country, face nine rivals and conquer all ten. Every battle, every dice roll and every AI decision is on
            the record.
          </p>
          <div className="mt-8 flex max-w-sm flex-col gap-3">
            <TerminalChoice href="#how-it-works" primary>
              How it works
            </TerminalChoice>
          </div>
          <p className="t-small mt-6 font-mono uppercase tracking-[0.08em] text-muted-foreground">
            &gt; Awaiting orders
            <Cursor />
          </p>
        </div>
        <div className="flex justify-center md:justify-end">
          <div className="w-full max-w-xs">
            <HudPanel
              label="[ 00 ] Briefing"
              className="[--tag:var(--orange)] tag-glow"
              status={<StatusLine system="Session" word={session.word} state={session.state} />}
            >
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 font-mono text-sm uppercase tracking-[0.06em]">
                <dt className="text-orange">Nations</dt>
                <dd className="text-right text-text">10</dd>
                <dt className="text-orange">Players</dt>
                <dd className="text-right text-text">1 human, 9 AI</dd>
                <dt className="text-orange">Goal</dt>
                <dd className="text-right text-text">Hold all ten</dd>
              </dl>
            </HudPanel>
          </div>
        </div>
      </div>
    </section>
  );
}
