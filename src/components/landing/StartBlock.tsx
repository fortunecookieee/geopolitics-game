"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Button, ButtonLink } from "@/components/ui/button";
import { CampaignCard } from "./CampaignCard";

/**
 * DESIGN.md 9.9: the large solid orange block, the only orange on the landing page and the only place with "Start a
 * campaign". Text on the orange is --on-fill (about 5:1 on the muted orange); focus rings on the orange are dark
 * (fill-block). The call to action itself sits on the metal campaign card, where the focus ring is the usual grey.
 */
export function StartBlock() {
  const { state } = useAuth();
  return (
    <section aria-labelledby="start-title" className="mx-auto w-full max-w-[1280px] px-4 py-12 md:px-6 md:py-16 lg:px-8">
      <div className="cut-lg fill-block grid gap-8 p-6 text-on-fill [--cut-border:var(--orange)] [--cut-fill:var(--orange)] md:grid-cols-[1fr_auto] md:items-center md:gap-10 md:p-12">
        <div>
          <p className="t-h3 mb-3">Mission 01 · Open</p>
          <h2 id="start-title" className="t-h1 text-balance break-words">
            Start a campaign
          </h2>
          <p className="mt-3 max-w-xl text-lg font-medium">
            It takes a minute to sign up. Choose your nation, set the difficulty and take the first turn.
          </p>
        </div>
        <CampaignCard>
          {state.status === "loading" ? (
            <div className="flex">
              <Button size="lg" loading />
            </div>
          ) : state.status === "signedIn" ? (
            <div className="flex flex-col gap-2">
              <Button size="lg" aria-disabled disabled>
                Continue
              </Button>
              <p className="t-micro font-mono uppercase tracking-[0.08em] text-muted-foreground">Campaigns open soon</p>
            </div>
          ) : (
            <div className="flex">
              <ButtonLink href="/signup" size="lg">
                Start a campaign
              </ButtonLink>
            </div>
          )}
        </CampaignCard>
      </div>
    </section>
  );
}
