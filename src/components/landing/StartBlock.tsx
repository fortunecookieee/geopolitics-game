"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { CampaignCard } from "./CampaignCard";

/**
 * DESIGN.md 9.9: the "Start a campaign" block is the metal campaign card itself (it replaced the orange block), the
 * same width and spacing so the page does not shift. Its text sits on a dark plate (98%, so the amber heading keeps 4.5:1
 * even when the brightest metal light crosses behind it). It has no button of its own (owner, 2026-10-27: the orange button was removed); visitors sign up
 * from the header's SIGN UP. Signed in: a grey, disabled CONTINUE on the right until the new-game screen exists.
 */
export function StartBlock() {
  const { state } = useAuth();
  return (
    <section aria-labelledby="start-title" className="mx-auto w-full max-w-[1280px] px-4 py-12 md:px-6 md:py-16 lg:px-8">
      <CampaignCard>
        <div className="grid gap-6 md:min-h-[215px] md:grid-cols-[1fr_auto] md:items-center md:gap-10">
          <div className="cut-md p-5 [--cut-border:var(--line-strong)] [--cut-fill:color-mix(in_srgb,var(--surface-1)_98%,transparent)] md:p-6">
            <span className="cut-sm t-micro inline-block px-2 py-0.5 uppercase tracking-[0.08em] text-orange [--cut-border:var(--orange)] [--cut-fill:var(--bg)]">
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
          {state.status === "signedIn" ? (
            <div className="flex w-full flex-col gap-2 md:w-auto md:min-w-64">
              <Button variant="secondary" size="lg" aria-disabled disabled>
                Continue
              </Button>
              <p className="t-micro font-mono uppercase tracking-[0.08em] text-muted-foreground">Campaigns open soon</p>
            </div>
          ) : null}
        </div>
      </CampaignCard>
    </section>
  );
}
