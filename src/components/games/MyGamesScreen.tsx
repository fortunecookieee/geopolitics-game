"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth, useRequireUser } from "@/components/auth/AuthProvider";
import { Cursor } from "@/components/hud/Cursor";
import { HudPanel } from "@/components/hud/HudPanel";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { Flag } from "@/components/newgame/Flag";
import { ResignControl } from "@/components/board/ResignControl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FAILURE_COPY } from "@/lib/board";
import {
  FILTERS,
  statusLabel,
  resignFromList,
  actionOf,
  applyFilter,
  difficultyText,
  fetchMyGames,
  lastPlayedText,
  limitText,
  unfinishedCount,
  type MyGame,
  type SortOrder,
  type StatusFilter,
} from "@/lib/myGames";

const tag = "[--tag:var(--orange)] tag-glow";
const SEARCH_DELAY_MS = 300;

/**
 * My games (task 8.4, DESIGN.md 9.18). Signed-in only. One list of the person's own campaigns from GET /api/games:
 * the search and the sort are answered by the server, the ALL / IN PROGRESS / FINISHED filter is applied here. The
 * count of unfinished campaigns is always the whole list's (it is only updated by a load that had no search).
 */
export function MyGamesScreen() {
  const user = useRequireUser("/games");
  const { getService } = useAuth();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<SortOrder>("newest");
  const [games, setGames] = useState<MyGame[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [unfinished, setUnfinished] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return undefined;
    let live = true;
    void (async () => {
      const token = await getService().getIdToken().catch(() => null);
      const result = token ? await fetchMyGames(token, search, sort) : ({ ok: false, failure: "signed_out" } as const);
      if (!live) return;
      if (result.ok) {
        setGames(result.value);
        setFailure(null);
        if (search === "") setUnfinished(unfinishedCount(result.value));
      } else {
        setFailure(FAILURE_COPY[result.failure]);
      }
      setNow(Date.now());
    })();
    return () => {
      live = false;
    };
  }, [signedIn, getService, search, sort, attempt]);

  if (!user) {
    return (
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-4 px-4 py-12 md:px-6 lg:px-8">
        <div role="status" aria-busy="true">
          <SegmentedBar label="Checking your sign-in" />
        </div>
      </main>
    );
  }

  const shown = games ? applyFilter(games, filter) : [];
  const nothingYet = games !== null && games.length === 0 && search === "";

  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-10 md:px-6 md:py-14 lg:px-8">
      <h1 className="t-h1 glow-title text-text">My games</h1>
      <p className="t-small mt-2 font-mono uppercase tracking-[0.08em] text-muted-foreground">
        &gt; Every campaign you have started.
        <Cursor />
      </p>

      <div className="mt-8 flex flex-col gap-8">
        <HudPanel label="[ 01 ] Campaigns" metal className={tag}>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p data-testid="limit" role="status" className="t-micro font-mono uppercase tracking-[0.08em] text-text">
                {unfinished === null ? "COUNTING CAMPAIGNS…" : limitText(unfinished)}
              </p>
              <TerminalChoice compact href="/new-game" primary>
                New campaign
              </TerminalChoice>
            </div>

            {nothingYet ? null : (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="games-search">Search campaigns</Label>
                  <Input id="games-search" type="search" autoComplete="off" placeholder="Type a country name" value={typed} onChange={(e) => setTyped(e.target.value)} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
                    {FILTERS.map((f) => (
                      <TerminalChoice key={f.value} compact selected={filter === f.value} onClick={() => setFilter(f.value)}>
                        {f.label}
                      </TerminalChoice>
                    ))}
                  </div>
                  <TerminalChoice compact onClick={() => setSort(sort === "newest" ? "oldest" : "newest")} aria-pressed={undefined} aria-label={`Sort: ${sort === "newest" ? "newest" : "oldest"} first. Press to reverse.`}>
                    Sort: {sort === "newest" ? "Newest first" : "Oldest first"}
                  </TerminalChoice>
                </div>
              </>
            )}

            {failure ? (
              <div role="alert" className="flex flex-col gap-3">
                <p className="font-mono text-sm uppercase tracking-[0.06em] text-danger">{failure}</p>
                <TerminalChoice compact onClick={() => setAttempt((n) => n + 1)}>
                  Retry
                </TerminalChoice>
              </div>
            ) : games === null ? (
              <div role="status" aria-busy="true">
                <SegmentedBar label="Loading your campaigns" />
              </div>
            ) : nothingYet ? (
              <p className="font-mono text-sm uppercase tracking-[0.06em] text-text">
                <Link href="/new-game" className="text-phosphor underline underline-offset-4">
                  &gt; NO CAMPAIGNS YET. START ONE.
                </Link>
              </p>
            ) : shown.length === 0 ? (
              <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; No campaigns match. Clear the search or pick ALL.</p>
            ) : (
              <ul aria-label="Campaigns" className="flex flex-col border border-line-strong bg-surface-1">
                {shown.map((g) => {
                  const action = actionOf(g);
                  return (
                    <li key={g.id} data-game={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-3 last:border-b-0">
                      <Flag code={g.humanCountryCode} name={g.humanCountryName} />
                      <div className="min-w-0 grow basis-40">
                        <p className="truncate font-mono text-sm uppercase tracking-[0.06em] text-text">{g.humanCountryName}</p>
                        <p className="t-micro uppercase tracking-[0.06em] text-muted-foreground">
                          {difficultyText(g.difficulty)} · ROUND {g.round} · {now === null ? "" : lastPlayedText(g.updatedAt, now)}
                        </p>
                      </div>
                      <span
                        data-testid="status"
                        className={`t-micro cut-sm px-2 py-0.5 uppercase tracking-[0.08em] [--cut-fill:var(--surface-1)] ${
                          g.status === "in_progress" ? "text-phosphor [--cut-border:var(--phosphor)]" : g.status === "won" ? "text-text [--cut-border:var(--owner-1)]" : "text-muted-foreground [--cut-border:var(--line-strong)]"
                        }`}
                      >
                        {statusLabel(g)}
                      </span>
                      <TerminalChoice compact href={action.href}>
                        {action.label}
                      </TerminalChoice>
                      {g.status === "in_progress" ? (
                        <div className="basis-full">
                          <ResignControl
                            onConfirm={async () => {
                              const token = await getService().getIdToken().catch(() => null);
                              if (!token) return { ok: false as const, failure: "signed_out" as const };
                              const r = await resignFromList(g.id, token);
                              if (r.ok) setAttempt((n) => n + 1); // the list is read again: the row is now RESIGNED and the slot is free
                              return r.ok ? { ok: true as const } : r;
                            }}
                          />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </HudPanel>
      </div>
    </main>
  );
}
