"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Button, ButtonLink } from "@/components/ui/button";
import { CampaignCard } from "./CampaignCard";

/**
 * DESIGN.md 9.9: the "Start a campaign" block is the metal campaign card itself (it replaced the orange block), the
 * same width and spacing so the page does not shift. Text on the left (on a dark plate, so it stays readable when the
 * light crosses the metal), the call to action on the right; stacked on phones. The START A CAMPAIGN button is the main
 * call to action, the only orange on the landing page (the `attack` button: orange fill, black text, orange neon hover,
 * grey focus ring). Signed in: a grey, disabled CONTINUE until the new-game screen exists.
 */
export function StartBlock() {
  const { state } = useAuth();
  return (
    <section aria-labelledby="start-title" className="mx-auto w-full max-w-[1280px] px-4 py-12 md:px-6 md:py-16 lg:px-8">
      <CampaignCard>
        <div className="grid gap-6 md:min-h-[215px] md:grid-cols-[1fr_auto] md:items-center md:gap-10">
          <div className="cut-md p-5 [--cut-border:var(--line-strong)] [--cut-fill:color-mix(in_srgb,var(--surface-1)_85%,transparent)] md:p-6">
            <span className="cut-sm t-micro inline-block px-2 py-0.5 uppercase tracking-[0.08em] text-phosphor [--cut-border:var(--phosphor)] [--cut-fill:var(--bg)]">
              Mission 01 · Campaign · Open
            </span>
            <h2 id="start-title" className="t-h1 glow-title mt-4 text-balance break-words text-text">
              Start a campaign
            </h2>
            <p className="mt-3 max-w-xl text-lg text-text">
              It takes a minute to sign up. Choose your nation, set the difficulty and take the first turn.
            </p>
            <p className="t-micro mt-4 font-mono uppercase tracking-[0.08em] text-muted-foreground">10 nations · 1 winner</p>
          </div>
          <div className="flex md:min-w-64 md:justify-end">
            {state.status === "loading" ? (
              <Button variant="secondary" size="lg" loading />
            ) : state.status === "signedIn" ? (
              <div className="flex w-full flex-col gap-2 md:w-auto">
                <Button variant="secondary" size="lg" aria-disabled disabled>
                  Continue
                </Button>
                <p className="t-micro font-mono uppercase tracking-[0.08em] text-muted-foreground">Campaigns open soon</p>
              </div>
            ) : (
              <ButtonLink href="/signup" variant="attack" size="lg">
                Start a campaign
              </ButtonLink>
            )}
          </div>
        </div>
      </CampaignCard>
    </section>
  );
}
