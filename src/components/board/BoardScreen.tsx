"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { FAILURE_COPY, battleOf, type Display, type GameView, type Names, homeCodes, namesOf, resultLine } from "@/lib/board";
import { BattlePanel } from "./BattlePanel";
import { CommandPanel } from "./CommandPanel";
import { CommentaryPanel } from "./CommentaryPanel";
import { EventFeed } from "./EventFeed";
import { GlobePanel } from "./GlobePanel";
import { PhaseTracker, WhatNow } from "./GuideBar";
import { TurnTrack } from "./TurnTrack";
import { HowToPlay } from "./HowToPlay";
import { PlayersPanel } from "./PlayersPanel";
import { ResignControl } from "./ResignControl";
import { Section } from "./Section";
import { Theatre } from "./Theatre";
import { useBoard } from "./useBoard";
import { useCommand } from "./useCommand";
import { useCompact } from "./useCompact";
import { useFeedCollapsed } from "./useFeedCollapsed";
import { stepOf, whatNow } from "@/lib/gameGuide";
import { globeFocus } from "@/lib/globe/focus";

/**
 * The game board (task 8.5, DESIGN.md 9.17). Anyone can look: the real state, the whole event history, and NPC turns
 * played back at 1X/2X/4X (display only). The owner also plays: COMMAND (what the state allows) and BATTLE (rolls); the
 * server decides everything. Above everything: the turn-order track, the "what now?" sentence and the turn steps. Desktop:
 * command, the country cards and the rival strip on the left; the attack globe, the battle and the commentary in the middle;
 * the event feed on the right. Phone: one column (theatre, globe, battle, a sticky command bar, then the collapsed
 * commentary, feed and players).
 */
export function BoardScreen({ gameId }: { gameId: string }) {
  const b = useBoard(gameId);
  const names = useMemo(() => (b.game ? namesOf(b.game) : null), [b.game]);
  const homes = useMemo(() => homeCodes(b.events), [b.events]);

  if (b.load === "loading") {
    return (
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-10 md:px-6 lg:px-8">
        <div role="status" aria-busy="true">
          <SegmentedBar label="Loading the campaign" />
        </div>
      </main>
    );
  }
  if (b.load !== "ready" || !b.game || !b.display || !names) {
    return (
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-10 md:px-6 lg:px-8">
        <div role="alert" className="flex max-w-md flex-col gap-3">
          <p className="font-mono text-sm uppercase tracking-[0.06em] text-danger">{b.load === "missing" ? FAILURE_COPY.not_found : FAILURE_COPY.server}</p>
          {b.load === "failed" ? <TerminalChoice onClick={() => void b.reload()}>Retry</TerminalChoice> : null}
        </div>
      </main>
    );
  }

  return <Board b={b} names={names} homes={homes} />;
}

function Board({ b, names, homes }: { b: ReturnType<typeof useBoard>; names: Names; homes: Record<string, string> }) {
  const game = b.game as GameView;
  const router = useRouter();
  const display = b.display as Display;
  const canAct = b.owner === true && game.isHumanTurn && game.status === "in_progress" && b.queued === 0;
  const c = useCommand(game, display, canAct, b.act, b.busy);
  const compact = useCompact();
  const [feedCollapsed, setFeedCollapsed] = useFeedCollapsed();
  const feedId = useId();
  // How many events there were when the feed was collapsed; the slim bar counts the lines that came in since.
  const [feedBase, setFeedBase] = useState(() => b.events.length);
  const newLines = Math.max(0, b.events.length - feedBase);
  // The command bar is fixed to the bottom of the screen on phones; its measured height becomes --command-bar-h, and the page
  // (body, so the footer too) gets that much bottom padding, so the last card, the panels and the footer scroll fully into view.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    const root = document.documentElement;
    if (!compact || !el || game.status !== "in_progress") return undefined; // no bar once the game is over
    const measure = () => root.style.setProperty("--command-bar-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--command-bar-h");
    };
  }, [compact, game.status]);
  const battle = useMemo(() => battleOf(b.events), [b.events]);
  const humanTurn = b.owner === true && game.isHumanTurn && game.status === "in_progress";
  const rolled = !!(battle?.last && game.activeAttack && battle.attackerCode === game.activeAttack.attackerCode && battle.defenderCode === game.activeAttack.defenderCode);
  const toLabel = c.mode === "attack" ? "Target" : c.mode === "reinforce" ? "Place here" : "To";
  const current = game.players.find((p) => p.id === display.currentPlayerId);
  const finished = game.status !== "in_progress";
  const result = resultLine(game);
  const spectating = b.owner === false;
  const rival = current && !(b.owner === true && current.id === game.humanPlayerId) ? current.name : null;
  const waiting = (b.queued > 0 || !game.isHumanTurn) && !b.busy;
  const countryName = (code: string) => game.countries.find((x) => x.code === code)?.name ?? code;
  const hint = { game, command: c.command, spectating, waiting, mode: c.mode, from: c.from, to: c.to, amount: c.amount, rolled };
  const sentence = whatNow({ ...hint, countryName, rival });
  const step = stepOf({ game, command: c.command, mode: c.mode });
  // What the globe looks at: the attack target the person is picking, their attack in progress, or a rival's attack on them.
  const focus = globeFocus({
    selection: { mode: c.mode, from: c.from, to: c.to },
    activeAttack: game.activeAttack,
    events: b.events,
    humanId: b.owner === true ? game.humanPlayerId : null,
    ownerOf: (code) => display.countries[code]?.ownerId,
  });

  const turnText = finished
    ? "> GAME OVER"
    : display.currentPlayerId === game.humanPlayerId && b.owner
      ? "> YOUR TURN"
      : `> ${(current?.name ?? "?").toUpperCase()} IS PLAYING`;

  return (
    <main className="mx-auto flex w-full max-w-[1680px] min-w-0 flex-1 flex-col px-4 py-3 md:px-6 md:py-8 lg:px-8">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 md:gap-x-4 md:gap-y-2">
        <h1 className="t-h1 text-text max-md:font-mono max-md:text-sm max-md:uppercase max-md:tracking-[0.08em]">Round {display.round}</h1>
        {spectating ? (
          <span role="status" className="cut-sm t-micro inline-block px-2 py-0.5 uppercase tracking-[0.08em] text-orange [--cut-border:var(--orange)] [--cut-fill:var(--bg)]">
            Spectating
          </span>
        ) : null}
        {spectating && b.live !== "off" ? (
          <span data-testid="live" role="status" className="cut-sm t-micro inline-block px-2 py-0.5 uppercase tracking-[0.08em] text-orange [--cut-border:var(--orange)] [--cut-fill:var(--bg)]">
            {b.live === "live" ? "Live" : "Paused"}
          </span>
        ) : null}
        <p aria-live="polite" className="font-mono text-sm uppercase tracking-[0.08em] text-text max-md:text-xs">
          {turnText}
        </p>
      </header>

      <TurnTrack game={game} display={display} homes={homes} finished={finished} />

      {result ? (
        <section role="status" aria-label="Game over" data-testid="game-over" className="mt-4 flex flex-col gap-3 border border-line-strong bg-surface-1 p-4 md:p-6">
          <h2 className="t-h1 glow-title text-text">GAME OVER</h2>
          <p className="font-mono text-sm uppercase tracking-[0.06em] text-text">{result}</p>
          <div className="max-w-xs">
            <TerminalChoice href={`/games/${encodeURIComponent(game.id)}/victory`} primary className="min-h-12 text-base">
              View result
            </TerminalChoice>
          </div>
        </section>
      ) : null}

      <div className="mt-4 flex flex-col gap-2" data-testid="guide">
        <WhatNow text={sentence} />
        <PhaseTracker step={step} />
      </div>
      {b.owner === true && game.status === "in_progress" ? <HowToPlay /> : null}

      <div aria-live="assertive" data-testid="board-line">
        {b.line ? <p className="mt-3 font-mono text-sm uppercase tracking-[0.06em] text-danger">{b.line}</p> : null}
      </div>
      {b.blocked ? (
        <div className="mt-2 max-w-xs">
          <TerminalChoice onClick={b.resume}>Resume</TerminalChoice>
        </div>
      ) : null}

      {/* Once the game is over the panels stay readable but dimmed, so the result above is the one thing to act on. */}
      <div data-testid="board-panels" data-dimmed={finished ? "true" : undefined} className={`flex min-w-0 flex-1 flex-col ${finished ? "opacity-50" : ""}`}>
        {/* Three columns from 1024px: left = command, the BOARD picker and the rivals (info only); middle = the big globe, the battle and the commentary; right = the event feed, which can collapse to a slim bar. Below that the three wrappers vanish (`contents`) and every panel is placed by its own phone order. */}
        <div className={`mt-6 grid min-w-0 flex-1 gap-6 max-lg:content-start ${feedCollapsed ? "lg:grid-cols-[18rem_minmax(0,1fr)_3.5rem] xl:grid-cols-[22rem_minmax(0,1fr)_3.5rem]" : "lg:grid-cols-[18rem_minmax(0,1fr)_18rem] xl:grid-cols-[22rem_minmax(0,1fr)_22rem]"}`}>
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
            {/* Once the game is over the COMMAND panel would be an empty box (every action is gone), so it is not drawn: the GAME OVER box above holds the View result button. */}
            {finished ? null : (
              <div
                ref={bar}
                data-testid="command-bar"
                className="min-w-0 max-lg:order-3 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[40dvh] max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:border-t max-lg:border-line-strong max-lg:bg-bg max-lg:px-3 max-lg:pt-2 max-lg:pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
              >
                <Section label="[ 00 ] Command" index={4} flatOnPhone>
                  <CommandPanel game={game} c={c} spectating={spectating} waiting={b.queued > 0 || !game.isHumanTurn} busy={b.busy} rolled={rolled} onEndTurn={() => void c.endTurn()} />
                </Section>
              </div>
            )}
            <div className="min-w-0 max-lg:order-1">
              <Section label="[ 02 ] Board" index={1}>
                <Theatre game={game} display={display} selectable={c.selectable} roleOf={c.pickRole} onPick={c.pick} chosen={{ from: c.from, to: c.to }} toLabel={toLabel} />
              </Section>
            </div>
            <div className="min-w-0 max-lg:order-6">
              <Section label="[ 01 ] Rivals (info only)" index={0} collapsedOnPhone>
                <PlayersPanel game={game} display={display} homes={homes} events={b.events} />
              </Section>
            </div>
          </div>
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
            <div className="min-w-0 max-lg:order-1">
              <Section label="[ 06 ] Globe" index={6} collapsedOnPhone>
                <GlobePanel game={game} display={display} focus={focus} />
              </Section>
            </div>
            {/* BATTLE and COMMENTARY sit side by side where the middle column is wide enough (from 1536px, or from 1280px with the feed collapsed), each only as tall as its content; on a phone this wrapper vanishes (`contents`) and each keeps its own order. */}
            <div className={`max-lg:contents lg:grid lg:min-w-0 lg:items-start lg:gap-6 ${feedCollapsed ? "xl:grid-cols-2" : "2xl:grid-cols-2"}`}>
              <div className="min-w-0 max-lg:order-2">
                <Section label="[ 04 ] Battle" index={3}>
                  <BattlePanel battle={battle} game={game} display={display} humanTurn={humanTurn} />
                </Section>
              </div>
              <div className="min-w-0 max-lg:order-4">
                <Section label="[ 05 ] Commentary" index={5} collapsedOnPhone foldBelow700>
                  <CommentaryPanel events={b.events} names={names} loading={b.commentaryLoading} gone={b.commentaryGone} />
                </Section>
              </div>
            </div>
          </div>
          <div className="contents lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:flex lg:min-w-0 lg:flex-col lg:gap-6 lg:self-start">
            {feedCollapsed ? (
              <button
                type="button"
                onClick={() => setFeedCollapsed(false)}
                aria-expanded="false"
                aria-controls={feedId}
                data-testid="feed-bar"
                className="cut-sm hidden min-h-44 w-14 cursor-pointer flex-col items-center gap-3 px-1 py-3 text-text outline-none [--cut-border:var(--line-strong)] [--cut-fill:var(--surface-2)] hover:[--cut-border:var(--phosphor)] focus-visible:outline-2 focus-visible:outline-grey lg:flex"
              >
                <span aria-hidden="true" className="font-mono text-sm">▸</span>
                <span className="t-micro font-semibold uppercase tracking-[0.12em] [writing-mode:vertical-rl]">Event feed</span>
                <span data-testid="feed-new" className="t-micro tabular-nums text-text">
                  {newLines > 0 ? `+${newLines}` : "0"}
                  <span className="sr-only"> new lines</span>
                </span>
              </button>
            ) : null}
            <div className={`min-w-0 max-lg:order-5 ${feedCollapsed ? "lg:hidden" : ""}`}>
              <Section label="[ 03 ] Event feed" index={2} collapsedOnPhone>
                <EventFeed
                  events={b.events}
                  game={game}
                  speed={b.speed}
                  onSpeed={b.setSpeed}
                  queued={b.queued}
                  onSkip={b.skip}
                  listId={feedId}
                  onCollapse={() => {
                    setFeedBase(b.events.length);
                    setFeedCollapsed(true);
                  }}
                />
              </Section>
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 font-mono text-sm uppercase tracking-[0.06em]">
          <Link href="/new-game" className="inline-block text-phosphor underline underline-offset-4">
            &gt; New campaign
          </Link>
          <Link href="/games" className="inline-block text-phosphor underline underline-offset-4">
            &gt; My games
          </Link>
        </div>
      </div>
      {b.owner === true && game.status === "in_progress" ? (
        <ResignControl
          className="mt-2"
          blocked={game.conquestPending ? "> SETTLE THE CONQUEST BEFORE RESIGNING." : null}
          onConfirm={async () => {
            const done = await b.act("resign");
            if (done) router.push(`/games/${encodeURIComponent(game.id)}/victory`);
            return done ? { ok: true as const } : { ok: false as const, failure: "refused" as const };
          }}
        />
      ) : null}
    </main>
  );
}
