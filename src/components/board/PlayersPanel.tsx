import { Flag } from "@/components/newgame/Flag";
import { soldiersText } from "@/lib/newGame";
import { profileOf, type BoardEvent, type Display, type GameView } from "@/lib/board";
import { lastMoveOf } from "@/lib/gameGuide";
import { OwnerBadge } from "./OwnerBadge";

/**
 * RIVALS (info only, DESIGN.md 9.35): the nine rivals as plain, compact rows that look like text, not like buttons (no border box, no hover, no
 * pointer cursor, nothing to click: all choosing happens in the BOARD picker). Each row: flag, name, how many countries and soldiers they hold
 * now (the full words are there for screen readers), the personality badge, and their last move (read from the events shown so far, one
 * truncated line). A rival with no countries is greyed out. The game's difficulty is named once in the caption.
 */
export function PlayersPanel({ game, display, homes, events = [] }: { game: GameView; display: Display; homes: Record<string, string>; events?: readonly BoardEvent[] }) {
  const totals = (id: string) => {
    const owned = Object.values(display.countries).filter((c) => c.ownerId === id);
    return { countries: owned.length, soldiers: owned.reduce((sum, c) => sum + c.soldiers, 0) };
  };
  const difficulty = game.npc?.difficulty;
  const rivals = game.players.filter((p) => !p.isHuman);
  return (
    <div className="flex flex-col gap-2 cursor-default select-none">
      <p data-testid="difficulty" className="t-micro uppercase tracking-[0.08em] text-muted-foreground">
        {difficulty ? `Rivals play on ${difficulty.toUpperCase()} · ` : ""}countries / soldiers
      </p>
      <ul aria-label="Rivals" className="flex flex-col divide-y divide-line-strong/40">
        {rivals.map((p) => {
          const t = totals(p.id);
          const out = t.countries === 0;
          const profile = profileOf(game, p.id);
          const now = display.currentPlayerId === p.id;
          return (
            <li key={p.id} data-player={p.id} data-out={out ? "true" : undefined} aria-current={now ? "true" : undefined} className={`flex min-w-0 flex-col gap-0.5 py-1.5 ${out ? "opacity-50 grayscale" : ""}`}>
              <span className="flex min-w-0 items-center gap-2">
                {homes[p.id] ? <Flag code={homes[p.id]} name={p.name} /> : null}
                <span className="min-w-0 flex-1 truncate">
                  <OwnerBadge players={game.players} ownerId={p.id} />
                </span>
                <span className="t-micro shrink-0 tabular-nums uppercase text-text">
                  <span className="sr-only">{out ? "OUT" : `${t.countries} ${t.countries === 1 ? "COUNTRY" : "COUNTRIES"} · ${soldiersText(t.soldiers)}`}</span>
                  <span aria-hidden="true">{out ? "OUT" : `${t.countries} / ${t.soldiers}`}</span>
                </span>
                {profile ? (
                  <span data-testid="profile" className="t-micro shrink-0 uppercase tracking-[0.08em] text-muted-foreground">
                    {profile}
                  </span>
                ) : null}
              </span>
              <span data-testid="last-move" className="t-small min-w-0 truncate pl-1 text-muted-foreground">
                {out ? "Eliminated" : lastMoveOf(events, game, p.id)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
