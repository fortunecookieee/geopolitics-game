"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { CampaignCard } from "./CampaignCard";

/**
 * DESIGN.md 9.9: the "Start a campaign" block is the metal campaign card itself (it replaced the orange block), the
 * same width and spacing so the page does not shift. There is no plate or panel over it: the text sits directly on the
 * metal (dark graphite: a neutral grey tint, shine 0.3, glare 0.2, whose brightest possible surface the tests compute from the
 * shader: 81/255, so the warm off-white keeps 5.4:1). Only off-white text goes on it (muted, green and amber text would
 * fail there); the amber tag is a black chip. It has no button of its own (the orange button was removed); visitors sign
 * up from the header's SIGN UP. Signed in: a grey, disabled CONTINUE on the right until the new-game screen exists.
 */
export function StartBlock() {
  const { state } = useAuth();
  return (
    <section aria-labelledby="start-title" className="mx-auto w-full max-w-[1280px] px-4 py-12 md:px-6 md:py-16 lg:px-8">
      <CampaignCard>
        <div className="grid gap-6 md:min-h-[215px] md:grid-cols-[1fr_auto] md:items-center md:gap-10">
          <div className="p-5 md:p-6">
            <span className="cut-sm t-micro inline-block px-2 py-0.5 uppercase tracking-[0.08em] text-orange [--cut-border:var(--orange)] [--cut-fill:var(--bg)]">
              Mission 01 · Campaign · Open
            </span>
            <h2 id="start-title" className="t-h1 glow-title mt-4 text-balance break-words text-text">
              Start a campaign
            </h2>
            <p className="mt-3 max-w-xl text-lg text-text">
              It takes a minute to sign up. Choose your nation, set the difficulty and take the first turn.
            </p>
            <p className="t-micro mt-4 font-mono uppercase tracking-[0.08em] text-text">10 nations · 1 winner</p>
          </div>
          {state.status === "signedIn" ? (
            <div className="flex w-full flex-col gap-2 md:w-auto md:min-w-64">
              <Button variant="secondary" size="lg" aria-disabled disabled>
                Continue
              </Button>
              <p className="t-micro font-mono uppercase tracking-[0.08em] text-text">Campaigns open soon</p>
            </div>
          ) : null}
        </div>
      </CampaignCard>
    </section>
  );
}
