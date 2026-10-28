"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CenteredMain } from "@/components/layout/CenteredMain";
import { HudPanel } from "@/components/hud/HudPanel";

/**
 * PLACEHOLDER for task 8.5 (the game board). It exists so the new-game flow can be tested end to end: it shows the
 * game id and the player's country, read from the public game view. 8.5 replaces this component with the real board.
 */
export function CampaignPlaceholder({ gameId }: { gameId: string }) {
  const [country, setCountry] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void fetch(`/api/games/${encodeURIComponent(gameId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { game?: { humanPlayerId: string; countries: { ownerId: string; name: string }[] } } | null) => {
        const game = body?.game;
        const mine = game?.countries.find((c) => c.ownerId === game.humanPlayerId);
        if (live && mine) setCountry(mine.name);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [gameId]);

  return (
    <CenteredMain width="max-w-xl">
      <HudPanel label="[ 01 ] Campaign" metal className="w-full [--tag:var(--orange)] tag-glow">
        <h1 className="t-h2 text-text">&gt; CAMPAIGN CREATED</h1>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-sm uppercase tracking-[0.06em]">
          <dt className="text-muted-foreground">Game ID</dt>
          <dd className="break-all text-right text-text">{gameId}</dd>
          <dt className="text-muted-foreground">Your nation</dt>
          <dd className="text-right text-text">{country ?? "…"}</dd>
        </dl>
        <p className="mt-4 font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; The game board arrives in a later task.</p>
        <Link href="/" className="mt-4 inline-block font-mono text-sm uppercase tracking-[0.06em] text-phosphor underline underline-offset-4">
          &gt; Back to home
        </Link>
      </HudPanel>
    </CenteredMain>
  );
}
