"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { FAILURE_COPY, battleOf, type Display, type GameView, type Names, homeCodes, namesOf, ownerSlot, resultLine } from "@/lib/board";
import { BattlePanel } from "./BattlePanel";
import { CommandPanel } from "./CommandPanel";
import { CommentaryPanel } from "./CommentaryPanel";
import { EventFeed } from "./EventFeed";
import { GlobePanel } from "./GlobePanel";
import { PhaseTracker, WhatNow } from "./GuideBar";
import { HowToPlay } from "./HowToPlay";
import { PlayersPanel } from "./PlayersPanel";
import { ResignControl } from "./ResignControl";
import { Section } from "./Section";
import { Theatre } from "./Theatre";
import { useBoard } from "./useBoard";
import { useCommand } from "./useCommand";
import { useCompact } from "./useCompact";
import { stepOf, whatNow } from "@/lib/gameGuide";
import { globeFocus } from "@/lib/globe/focus";

/**
 * The game board (task 8.5, DESIGN.md 9.17). Anyone can look: the real state, the whole event history, and NPC turns
 * played back at 1X/2X/4X (display only). The owner also plays: COMMAND (what the state allows) and BATTLE (rolls); the
 * server decides everything. Above everything: the "what now?" sentence and the turn steps. Desktop: the rival strip across
 * the top; command and commentary on the left, the attack globe, the theatre and the battle in the middle, the feed on the
 * right. Phone: one column (theatre, globe, battle, a sticky command bar, then the collapsed feed and players).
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
  // The command bar is fixed to the bottom of the screen on phones; its measured height becomes --command-bar-h, and the page
  // (body, so the footer too) gets that much bottom padding, so the last card, the panels and the footer scroll fully into view.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    const root = document.documentElement;
    if (!compact || !el) return undefined;
    const measure = () => root.style.setProperty("--command-bar-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--command-bar-h");
    };
  }, [compact]);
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
    <main className="mx-auto flex w-full max-w-[1280px] min-w-0 flex-1 flex-col px-4 py-3 md:px-6 md:py-8 lg:px-8">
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

      <div aria-label="Turn order" role="img" className="mt-2 flex gap-1 md:mt-3" data-testid="turn-bar">
        {game.players.map((p) => (
          <span
            key={p.id}
            aria-hidden="true"
            style={{ backgroundColor: `var(--owner-${Math.max(0, ownerSlot(game.players, p.id)) + 1})` }}
            className={`h-2 min-w-0 grow ${p.id === display.currentPlayerId ? "opacity-100 outline outline-2 outline-offset-2 outline-grey" : "opacity-40"}`}
          />
        ))}
      </div>

      {result ? (
        <div className="mt-4 flex flex-col gap-2" role="status">
          <p className="font-mono text-sm uppercase tracking-[0.06em] text-text">{result}</p>
          <div className="max-w-xs">
            <TerminalChoice href={`/games/${encodeURIComponent(game.id)}/victory`} primary>
              View result
            </TerminalChoice>
          </div>
        </div>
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

      <div className="mt-6 grid min-w-0 flex-1 gap-6 max-lg:content-start lg:grid-cols-[17rem_minmax(0,1fr)_22rem] lg:grid-rows-[auto_auto_auto_auto_1fr]">
        <div className="min-w-0 max-lg:order-1 lg:col-start-2 lg:row-start-3">
          <Section label="[ 02 ] Theatre" index={1}>
            <Theatre game={game} display={display} selectable={c.selectable} roleOf={c.pickRole} onPick={c.pick} chosen={{ from: c.from, to: c.to }} toLabel={toLabel} />
          </Section>
        </div>
        <div className="min-w-0 max-lg:order-1 lg:col-start-2 lg:row-start-2">
          <Section label="[ 06 ] Globe" index={6} collapsedOnPhone>
            <GlobePanel game={game} display={display} focus={focus} />
          </Section>
        </div>
        <div className="min-w-0 max-lg:order-2 lg:col-start-2 lg:row-span-2 lg:row-start-4">
          <Section label="[ 04 ] Battle" index={3}>
            <BattlePanel battle={battle} game={game} display={display} humanTurn={humanTurn} />
          </Section>
        </div>
        <div
          ref={bar}
          data-testid="command-bar"
          className="min-w-0 max-lg:order-3 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[40dvh] max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:border-t max-lg:border-line-strong max-lg:bg-bg max-lg:px-3 max-lg:pt-2 max-lg:pb-[calc(env(safe-area-inset-bottom)+0.5rem)] lg:col-start-1 lg:row-span-2 lg:row-start-2"
        >
          <Section label="[ 00 ] Command" index={4} flatOnPhone>
            <CommandPanel game={game} c={c} spectating={spectating} waiting={b.queued > 0 || !game.isHumanTurn} busy={b.busy} rolled={rolled} onEndTurn={() => void c.endTurn()} />
          </Section>
        </div>
        <div className="min-w-0 max-lg:order-4 lg:col-start-1 lg:row-span-2 lg:row-start-4">
          <Section label="[ 05 ] Commentary" index={5} collapsedOnPhone>
            <CommentaryPanel events={b.events} names={names} loading={b.commentaryLoading} gone={b.commentaryGone} />
          </Section>
        </div>
        <div className="min-w-0 max-lg:order-5 lg:col-start-3 lg:row-span-4 lg:row-start-2">
          <Section label="[ 03 ] Event feed" index={2} collapsedOnPhone>
            <EventFeed events={b.events} game={game} speed={b.speed} onSpeed={b.setSpeed} queued={b.queued} onSkip={b.skip} />
          </Section>
        </div>
        <div className="min-w-0 max-lg:order-6 lg:col-span-3 lg:col-start-1 lg:row-start-1">
          <Section label="[ 01 ] Players" index={0} collapsedOnPhone>
            <PlayersPanel game={game} display={display} homes={homes} events={b.events} />
          </Section>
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
