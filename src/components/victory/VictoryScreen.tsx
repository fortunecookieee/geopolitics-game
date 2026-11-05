"use client";

import { useEffect, useState } from "react";
import { HudPanel } from "@/components/hud/HudPanel";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { HeroGlobe } from "@/components/landing/HeroGlobe";
import { Flag } from "@/components/newgame/Flag";
import { fetchAllEvents, fetchGame, FAILURE_COPY, homeCodes, profileOf, resultLine, standingsOf, type BoardEvent, type GameView } from "@/lib/board";
import { soldiersText } from "@/lib/newGame";
import { StatsPanel } from "./StatsPanel";
import { VictoryCardControl } from "./VictoryCard";

const tag = "[--tag:var(--orange)] tag-glow";
const chip = "t-micro cut-sm px-1.5 py-px uppercase tracking-[0.08em] [--cut-fill:var(--surface-1)]";

/**
 * The victory and defeat screen (task 8.11, DESIGN.md 9.19). It reads the public game and its events and decides
 * nothing. A WIN has the one calm animated element, the pixel globe (it pauses off screen and stands still under reduced
 * motion); a LOSS has the same globe as a still frame.
 * A game that is not finished sends the visitor back to the board.
 */
export function VictoryScreen({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameView | null>(null);
  const [events, setEvents] = useState<BoardEvent[] | null>(null);
  const [failed, setFailed] = useState<"missing" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void Promise.all([fetchGame(gameId), fetchAllEvents(gameId)]).then(([g, e]) => {
      if (!live) return;
      if (!g.ok) {
        setFailed(g.failure === "not_found" ? "missing" : "failed");
        return;
      }
      setGame(g.value);
      setEvents(e.ok ? e.value : []);
    });
    return () => {
      live = false;
    };
  }, [gameId, attempt]);

  const board = (
    <TerminalChoice compact href={`/games/${encodeURIComponent(gameId)}`}>
      View board
    </TerminalChoice>
  );

  if (failed) {
    return (
      <div role="alert" className="flex flex-col gap-3">
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-danger">{failed === "missing" ? FAILURE_COPY.not_found : FAILURE_COPY.server}</p>
        <div className="flex flex-wrap gap-2">
          {failed === "failed" ? (
            <TerminalChoice
              compact
              onClick={() => {
                setFailed(null);
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </TerminalChoice>
          ) : null}
          <TerminalChoice compact href="/games">
            My games
          </TerminalChoice>
        </div>
      </div>
    );
  }
  if (!game || !events) {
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
        <div className="flex flex-wrap gap-2">{board}</div>
      </div>
    );
  }

  const won = game.status === "won";
  const resigned = game.result?.resigned === true;
  const homes = homeCodes(events);
  const standings = standingsOf(game);
  const story = [...events].reverse().find((e) => e.type === "game_over" && e.commentary)?.commentary ?? null;

  return (
    // From 1024px: two columns (the heading, standings and story on the left; STATISTICS on the right, sticky and scrolling inside itself). Below that: one column, as before.
    <div data-testid="result-layout" className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start lg:gap-8">
      <div data-testid="result-main" className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h1 data-testid="outcome" className={won ? "t-h1 glow-title text-text" : "t-h1 text-danger"}>
            {won ? "WIN" : resigned ? "RESIGNED" : "LOSS"}
          </h1>
          <p role="status" className="mt-2 font-mono text-sm uppercase tracking-[0.06em] text-text lg:text-base">
            {resultLine(game)}
          </p>
        </div>
        <div aria-hidden="true" data-testid="outcome-art" data-kind={won ? "globe" : "still"} className="relative size-36 shrink-0 md:size-44">
          <HeroGlobe still={!won} className="size-full" />
        </div>
      </div>

      <HudPanel label="[ 01 ] Final standings" metal className={tag}>
        <table className="w-full table-fixed border-collapse font-mono text-sm uppercase tracking-[0.04em] lg:text-base">
          <caption className="sr-only">Final standings</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground lg:text-sm">
              <th scope="col" className="w-9 py-1 font-normal">#</th>
              <th scope="col" className="py-1 font-normal">Nation / owner</th>
              <th scope="col" className="w-20 py-1 text-right font-normal md:w-28">Countries</th>
              <th scope="col" className="w-20 py-1 text-right font-normal md:w-28">Soldiers</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((s, i) => {
              const home = homes[s.player.id];
              const homeName = game.countries.find((c) => c.code === home)?.name ?? s.player.name;
              const isWinner = game.winnerId === s.player.id;
              const isYou = s.player.isHuman;
              return (
                <tr
                  key={s.player.id}
                  data-player={s.player.id}
                  data-winner={isWinner ? "" : undefined}
                  style={isWinner ? { boxShadow: "inset 3px 0 0 var(--owner-1)", backgroundColor: "color-mix(in srgb, var(--owner-1) 10%, transparent)" } : undefined}
                  className="border-t border-line"
                >
                  <td className="py-2 pl-2 tabular-nums text-muted-foreground">{i + 1}</td>
                  <td className="min-w-0 py-2">
                    <div className="flex items-center gap-2">
                      <Flag code={home ?? game.countries.find((c) => c.ownerId === s.player.id)?.code ?? "XX"} name={homeName} />
                      <div className="min-w-0">
                        <p className="truncate text-text">{homeName}</p>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs normal-case text-muted-foreground lg:text-sm">
                          <span className="min-w-0 truncate">{s.player.name}</span>
                          {isWinner ? <span className={`${chip} text-text [--cut-border:var(--owner-1)]`}>Winner</span> : null}
                          {profileOf(game, s.player.id) ? <span data-testid="profile" className={`${chip} text-muted-foreground [--cut-border:var(--line-strong)]`}>{profileOf(game, s.player.id)}</span> : null}
                          {isYou ? <span className={`${chip} text-text [--cut-border:var(--line-strong)]`}>You</span> : null}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2 text-right tabular-nums text-text">{s.countries === 0 ? "OUT" : s.countries}</td>
                  <td className="py-2 pr-2 text-right tabular-nums text-text">{s.countries === 0 ? "—" : soldiersText(s.soldiers)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </HudPanel>

      {story ? (
        <HudPanel label="[ 02 ] How it ended" className={tag}>
          <p data-testid="story" className="font-sans text-base text-text lg:text-lg lg:leading-relaxed">
            {story}
          </p>
        </HudPanel>
      ) : null}

      <nav aria-label="Next" className="flex flex-wrap gap-2">
        <TerminalChoice compact primary href="/new-game">
          New campaign
        </TerminalChoice>
        <TerminalChoice compact href="/games">
          My games
        </TerminalChoice>
        {board}
        {won ? <VictoryCardControl game={game} events={events} /> : null}
      </nav>
      </div>
      <div
        data-testid="result-stats"
        tabIndex={0}
        role="region"
        aria-label="Game statistics"
        className="min-w-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-phosphor lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:max-h-[calc(100dvh-var(--header-h)-2rem)] lg:overflow-y-auto lg:overscroll-contain"
      >
        <StatsPanel game={game} events={events} />
      </div>
    </div>
  );
}

