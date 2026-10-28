"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth, useRequireUser } from "@/components/auth/AuthProvider";
import { Cursor } from "@/components/hud/Cursor";
import { HudPanel } from "@/components/hud/HudPanel";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  FAILURE_COPY,
  loadCountries,
  populationText,
  soldiersText,
  startCampaign,
  type CountryChoice,
  type Difficulty,
  type StartFailure,
} from "@/lib/newGame";
import { CountryPicker } from "./CountryPicker";
import { Flag } from "./Flag";

/** One plain line per difficulty. It only changes how well the nine AI rivals play; the rules never change. */
export const DIFFICULTY_LINES: Record<Difficulty, string> = {
  easy: "Rivals misjudge fights and sometimes blunder.",
  normal: "Rivals judge fights well and rarely blunder.",
  hard: "Rivals judge every fight perfectly and never blunder.",
};

const tag = "[--tag:var(--orange)] tag-glow";

type Phase = "idle" | "sending" | "failed";

/**
 * The new-game screen (task 8.3, DESIGN.md 9.14). Only a signed-in person may use it (signed out goes to the log-in
 * page and comes back). The browser sends two choices, the country and the difficulty; the server draws the nine
 * rivals, the seats and the first player. The form locks while the request is in flight, so it cannot be sent twice.
 */
export function NewGameScreen() {
  const user = useRequireUser("/new-game");
  const { getService } = useAuth();
  const router = useRouter();
  const [countries, setCountries] = useState<CountryChoice[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>(DEFAULT_DIFFICULTY);
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState<StartFailure | null>(null);
  const sending = useRef(false);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void loadCountries().then((list) => {
      if (!live) return;
      if (list) setCountries(list);
      else setLoadFailed(true);
    });
    return () => {
      live = false;
    };
  }, [attempt]);
  const retry = () => {
    setLoadFailed(false);
    setAttempt((n) => n + 1);
  };

  const chosen = countries?.find((c) => c.code === selected) ?? null;
  const busy = phase === "sending";

  async function start() {
    if (!chosen || sending.current) return; // a second press while the first is in flight does nothing
    sending.current = true;
    setPhase("sending");
    setFailure(null);
    const token = await getService().getIdToken().catch(() => null);
    const result = await startCampaign(token, chosen.code, difficulty);
    if (result.ok) {
      router.push(`/games/${encodeURIComponent(result.gameId)}`); // stays locked: the page is changing
      return;
    }
    sending.current = false;
    setFailure(result.failure);
    setPhase("failed");
  }

  if (!user) {
    return (
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-4 px-4 py-12 md:px-6 lg:px-8">
        <div role="status" aria-busy="true">
          <SegmentedBar label="Checking your sign-in" />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-10 md:px-6 md:py-14 lg:px-8">
      <h1 className="t-h1 glow-title text-text">New campaign</h1>
      <p className="t-small mt-2 font-mono uppercase tracking-[0.08em] text-muted-foreground">
        &gt; Choose your nation. Nine rivals will be drawn at random.
        <Cursor />
      </p>

      <div className="mt-8 grid min-w-0 gap-8 lg:grid-cols-[1.4fr_1fr]">
        <HudPanel label="[ 01 ] Choose your nation" metal index={0} className={`min-w-0 ${tag}`}>
          {countries ? (
            <CountryPicker countries={countries} selected={selected} onSelect={setSelected} disabled={busy} />
          ) : loadFailed ? (
            <div className="flex flex-col gap-3" role="alert">
              <p className="font-mono text-sm uppercase tracking-[0.06em] text-danger">ERROR: COULD NOT LOAD NATIONS. TRY AGAIN.</p>
              <TerminalChoice onClick={retry}>Retry</TerminalChoice>
            </div>
          ) : (
            <div role="status" aria-busy="true">
              <SegmentedBar label="Loading nations" />
            </div>
          )}
        </HudPanel>

        {/* Desktop: this column stays at the top while the page scrolls. Phones: `contents` makes its panels part of the page grid, so the start bar below can stick to the bottom of the screen. */}
        <div className="flex min-w-0 flex-col gap-8 max-lg:contents lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:self-start">
          <HudPanel label="[ 02 ] Briefing" metal index={1} className={tag}>
            {chosen ? (
              <div data-testid="preview" className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Flag code={chosen.code} name={chosen.name} />
                  <p className="min-w-0 break-words font-mono text-base uppercase tracking-[0.06em] text-text">{chosen.name}</p>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-sm uppercase tracking-[0.06em]">
                  <dt className="text-muted-foreground">Population</dt>
                  <dd className="text-right tabular-nums text-text">{populationText(chosen.population)}</dd>
                  <dt className="text-muted-foreground">Starting soldiers</dt>
                  <dd className="text-right tabular-nums text-text">{soldiersText(chosen.soldierValue)}</dd>
                </dl>
                <p className="font-mono text-sm uppercase tracking-[0.06em] text-text">Nine rivals will be drawn at random</p>
              </div>
            ) : (
              <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; No nation chosen yet.</p>
            )}
          </HudPanel>

          <HudPanel label="[ 03 ] Difficulty" metal index={2} className={tag}>
            <div role="group" aria-label="Difficulty" className="flex flex-col gap-3">
              {DIFFICULTIES.map((level) => (
                <div key={level} className="flex flex-col gap-1">
                  <TerminalChoice selected={difficulty === level} disabled={busy} onClick={() => setDifficulty(level)}>
                    {level}
                  </TerminalChoice>
                  <p className="t-small text-text">{DIFFICULTY_LINES[level]}</p>
                </div>
              ))}
            </div>
          </HudPanel>

          <div
            data-testid="start-bar"
            className="flex flex-col gap-3 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:-mx-4 max-lg:border-t max-lg:border-line-strong max-lg:bg-bg max-lg:px-4 max-lg:pt-3 max-lg:pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
          >
            <Button variant="attack" size="lg" disabled={!chosen || busy} aria-disabled={!chosen || busy} onClick={start}>
              &gt; Start campaign
            </Button>
            {busy ? (
              <div role="status">
                <p className="mb-2 font-mono text-sm uppercase tracking-[0.06em] text-text">&gt; CONNECTING...</p>
                <SegmentedBar label="Connecting" />
              </div>
            ) : null}
            {/* Always on the page, so a screen reader announces the text when it appears. */}
            <div aria-live="assertive" data-testid="start-error">
              {failure ? (
                <p className="font-mono text-sm uppercase tracking-[0.06em] text-danger">
                  {FAILURE_COPY[failure]}
                  {failure === "signed_out" ? (
                    <>
                      {" "}
                      <Link href="/login?next=%2Fnew-game" className="text-phosphor underline underline-offset-4">
                        &gt; Log in
                      </Link>
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
