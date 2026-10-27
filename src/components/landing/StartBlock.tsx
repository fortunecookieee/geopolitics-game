"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { Button, ButtonLink } from "@/components/ui/button";

/**
 * DESIGN.md 9.9: the large solid orange block, the only place on the landing page with "Start a campaign".
 * Text is --on-fill (about 5:1 on the muted amber orange); the button is dark with light text; focus rings are dark (fill-block).
 */
export function StartBlock() {
  const { state } = useAuth();
  return (
    <section aria-labelledby="start-title" className="mx-auto w-full max-w-[1280px] px-4 py-12 md:px-6 md:py-16 lg:px-8">
      <div className="cut-lg fill-block grid gap-6 p-6 text-on-fill [--cut-border:var(--orange)] [--cut-fill:var(--orange)] md:grid-cols-[1fr_auto] md:items-center md:gap-10 md:p-12">
        <div>
          <p className="t-h3 mb-3">Mission 01 · Open</p>
          <h2 id="start-title" className="t-h1 text-balance break-words">
            Start a campaign
          </h2>
          <p className="mt-3 max-w-xl text-lg font-medium">
            It takes a minute to sign up. Choose your nation, set the difficulty and take the first turn.
          </p>
        </div>
        <div className="flex md:min-w-64">
          {state.status === "loading" ? (
            <Button variant="dark" size="lg" loading />
          ) : state.status === "signedIn" ? (
            <div className="flex w-full flex-col gap-2">
              <Button variant="dark" size="lg" aria-disabled disabled>
                Continue
              </Button>
              <p className="t-micro font-mono uppercase tracking-[0.08em]">Campaigns open soon</p>
            </div>
          ) : (
            <ButtonLink href="/signup" variant="dark" size="lg">
              Start a campaign
            </ButtonLink>
          )}
        </div>
      </div>
    </section>
  );
}
