"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HudPanel } from "@/components/hud/HudPanel";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { Flag } from "@/components/newgame/Flag";
import { fetchGame, FAILURE_COPY, resultLine, standingsOf, type GameView } from "@/lib/board";
import { soldiersText } from "@/lib/newGame";
import { OwnerBadge } from "./OwnerBadge";

/**
 * PLACEHOLDER for task 8.9 (the real victory, defeat and eliminated screens): WIN or LOSS, the final standings from the
 * real state, and the ways onward. It reads the public game; it decides nothing.
 */
export function ResultScreen({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameView | null>(null);
  const [failed, setFailed] = useState<"missing" | "failed" | null>(null);

  useEffect(() => {
    let live = true;
    void fetchGame(gameId).then((r) => {
      if (!live) return;
      if (r.ok) setGame(r.value);
      else setFailed(r.failure === "not_found" ? "missing" : "failed");
    });
    return () => {
      live = false;
    };
  }, [gameId]);

  const back = (
    <Link href={`/games/${encodeURIComponent(gameId)}`} className="font-mono text-sm uppercase tracking-[0.06em] text-phosphor underline underline-offset-4">
      &gt; Back to the board
    </Link>
  );

  if (failed) {
    return (
      <div role="alert" className="flex flex-col gap-3">
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-danger">{failed === "missing" ? FAILURE_COPY.not_found : FAILURE_COPY.server}</p>
        {back}
      </div>
    );
  }
  if (!game) {
    return (
      <div role="status" aria-busy="true">
        <SegmentedBar label="Loading the result" />
      </div>
    );
  }
  if (game.status === "in_progress") {
    return (
      <div className="flex flex-col gap-3">
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-text">&gt; THIS CAMPAIGN IS NOT FINISHED YET.</p>
        {back}
      </div>
    );
  }

  const won = game.status === "won";
  return (
    <div className="flex flex-col gap-5">
      <h1 data-testid="outcome" className="t-h1 glow-title text-text">
        {won ? "WIN" : "LOSS"}
      </h1>
      <p role="status" className="font-mono text-sm uppercase tracking-[0.06em] text-text">
        {resultLine(game)}
      </p>
      <HudPanel label="[ 01 ] Final standings" metal className="[--tag:var(--orange)] tag-glow">
        <ol aria-label="Final standings" className="flex flex-col gap-2">
          {standingsOf(game).map((s, i) => (
            <li key={s.player.id} data-player={s.player.id} className="flex min-h-11 items-center gap-3">
              <span className="w-6 font-mono text-sm tabular-nums text-muted-foreground">{i + 1}</span>
              <Flag code={game.countries.find((c) => c.ownerId === s.player.id)?.code ?? "XX"} name={s.player.name} />
              <span className="min-w-0 grow">
                <OwnerBadge players={game.players} ownerId={s.player.id} />
              </span>
              <span className="text-right font-mono text-sm tabular-nums text-text">
                {s.countries === 0 ? "OUT" : `${s.countries} ${s.countries === 1 ? "COUNTRY" : "COUNTRIES"} · ${soldiersText(s.soldiers)}`}
              </span>
            </li>
          ))}
        </ol>
      </HudPanel>
      <div className="flex flex-col gap-2">
        <Link href="/new-game" className="font-mono text-sm uppercase tracking-[0.06em] text-phosphor underline underline-offset-4">
          &gt; Start a new campaign
        </Link>
        {back}
      </div>
      <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">&gt; The full result screen arrives in a later task.</p>
    </div>
  );
}
