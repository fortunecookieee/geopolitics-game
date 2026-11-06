"use client";

import { useMemo } from "react";
import { HudPanel } from "@/components/hud/HudPanel";
import { SegmentedBar } from "@/components/hud/SegmentedBar";
import { Flag } from "@/components/newgame/Flag";
import { homeCodes, standingsOf, type BoardEvent, type GameView } from "@/lib/board";
import { PAIR_WIN_CHANCE, computeGameStats, luckText, sampleTerritory } from "@/lib/gameStats";

const tag = "[--tag:var(--orange)] tag-glow";
const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The game statistics panel (bonus feature 1, BONUS_FEATURES.md). Every number comes from `computeGameStats`
 * (src/lib/gameStats.ts), which only adds up the saved events; nothing here is computed by the screen and nothing is stored.
 */
export function StatsPanel({ game, events }: { game: GameView; events: readonly BoardEvent[] }) {
  const stats = useMemo(() => computeGameStats(events), [events]);
  const homes = useMemo(() => homeCodes(events), [events]);
  const total = game.countries.length || 10;

  if (stats.battleRounds === 0 && stats.territory.length === 0) {
    return (
      <HudPanel label="[ 03 ] Statistics" className={tag}>
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; NO STATISTICS: THE EVENT LOG IS EMPTY.</p>
      </HudPanel>
    );
  }

  const human = game.players.find((p) => p.isHuman);
  const mine = stats.players.find((s) => s.playerId === human?.id);
  const order = standingsOf(game).map((s) => s.player);
  const territory = sampleTerritory(stats.territory);

  return (
    <HudPanel label="[ 03 ] Statistics" metal className={tag}>
      <div className="flex flex-col gap-6" data-testid="stats">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-sm uppercase tracking-[0.06em] sm:grid-cols-4 lg:grid-cols-2 lg:gap-y-4 lg:text-lg xl:grid-cols-4 xl:text-base">
          <div>
            <dt className="text-xs text-muted-foreground lg:text-sm">Rounds played</dt>
            <dd data-testid="stat-rounds" className="tabular-nums text-text">{stats.rounds}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground lg:text-sm">Battle rounds</dt>
            <dd data-testid="stat-battles" className="tabular-nums text-text">{stats.battleRounds}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground lg:text-sm">Your attacks won / lost</dt>
            <dd data-testid="stat-attacks" className="tabular-nums text-text">
              {mine?.attacksWon ?? 0} / {mine?.attacksLost ?? 0}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground lg:text-sm">Your dice luck</dt>
            <dd data-testid="stat-luck" className="tabular-nums text-text">{mine && mine.dicePairs > 0 ? luckText(mine) : "—"}</dd>
          </div>
        </dl>

        {mine && mine.dicePairs > 0 ? (
          <div className="flex flex-col gap-1">
            <p className="text-xs uppercase tracking-[0.08em] text-muted-foreground lg:text-sm">
              Your dice: {mine.diceWins} of {mine.dicePairs} pairs won, chance predicts {mine.expectedWins.toFixed(1)}
            </p>
            <SegmentedBar label="Your dice pairs won" value={mine.diceWins} max={mine.dicePairs} segments={20} valueText={`${pct(mine.diceWins / mine.dicePairs)} won, chance predicts ${pct(PAIR_WIN_CHANCE)}`} />
          </div>
        ) : null}

        <section aria-label="By nation">
          <h3 className="mb-2 font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground lg:text-sm">By nation</h3>
          <ul className="flex flex-col">
            {order.map((player) => {
              const s = stats.players.find((x) => x.playerId === player.id);
              const code = homes[player.id] ?? game.countries.find((c) => c.ownerId === player.id)?.code ?? "XX";
              const name = game.countries.find((c) => c.code === code)?.name ?? player.name;
              return (
                <li key={player.id} data-player={player.id} className="flex items-start gap-3 border-t border-line py-2 first:border-t-0">
                  <Flag code={code} name={name} />
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm uppercase tracking-[0.04em] text-text lg:text-base">
                      {name}
                      {player.isHuman ? " (you)" : ""}
                    </p>
                    <p className="font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground lg:text-sm">
                      ATTACKS {s?.attacksWon ?? 0} WON · {s?.attacksLost ?? 0} LOST · CONQUESTS {s?.conquests ?? 0} · SOLDIERS LOST {s?.soldiersLost ?? 0} · DICE {s?.diceWins ?? 0}/{s?.dicePairs ?? 0}
                      {s && s.dicePairs > 0 ? ` (${luckText(s)})` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Your territory by round">
          <h3 className="mb-2 font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground lg:text-sm">Your countries held, round by round</h3>
          <ol className="flex flex-col gap-1">
            {territory.map((t) => {
              const held = human ? (t.counts[human.id] ?? 0) : 0;
              return (
                <li key={t.round} data-round={t.round} className="grid grid-cols-[4.5rem_1fr] items-center gap-2 font-mono text-sm uppercase">
                  <span className="text-xs text-muted-foreground lg:text-sm">ROUND {t.round}</span>
                  <SegmentedBar label={`Round ${t.round}: you held ${held} of ${total} countries`} value={held} max={total} segments={total} valueText={`${held} / ${total}`} />
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </HudPanel>
  );
}
