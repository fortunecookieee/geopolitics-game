import { Flag } from "@/components/newgame/Flag";
import { soldiersText } from "@/lib/newGame";
import { profileOf, ownerSlot, type BoardEvent, type Display, type GameView } from "@/lib/board";
import { lastMoveOf } from "@/lib/gameGuide";
import { OwnerBadge } from "./OwnerBadge";

/**
 * The rival strip: one card per player with a thin owner-colour edge and their flag, how many countries and soldiers they hold now, their
 * personality badge, and their last move (read from the events shown so far). A player with no countries is greyed out.
 * The game's difficulty is named once in the caption.
 */
export function PlayersPanel({ game, display, homes, events = [] }: { game: GameView; display: Display; homes: Record<string, string>; events?: readonly BoardEvent[] }) {
  const totals = (id: string) => {
    const owned = Object.values(display.countries).filter((c) => c.ownerId === id);
    return { countries: owned.length, soldiers: owned.reduce((sum, c) => sum + c.soldiers, 0) };
  };
  const difficulty = game.npc?.difficulty;
  return (
    <div className="flex flex-col gap-2">
      {difficulty ? (
        <p data-testid="difficulty" className="t-micro uppercase tracking-[0.08em] text-muted-foreground">
          Rivals play on {difficulty.toUpperCase()}
        </p>
      ) : null}
      <ul aria-label="Players" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-2">
        {game.players.map((p) => {
          const t = totals(p.id);
          const out = t.countries === 0;
          const profile = profileOf(game, p.id);
          const now = display.currentPlayerId === p.id;
          return (
            <li
              key={p.id}
              data-player={p.id}
              data-out={out ? "true" : undefined}
              aria-current={now ? "true" : undefined}
              style={{ borderLeftColor: `var(--owner-${Math.max(0, ownerSlot(game.players, p.id)) + 1})` }}
              className={`flex min-h-11 min-w-0 flex-col gap-1 border border-l-2 border-line-strong p-2 ${p.isHuman ? "border-l-[var(--owner-1)]" : ""} ${now ? "bg-surface-2" : "bg-surface-1"} ${out ? "opacity-50 grayscale" : ""}`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {homes[p.id] ? <Flag code={homes[p.id]} name={p.name} /> : null}
                <OwnerBadge players={game.players} ownerId={p.id} />
              </span>
              <span className={`t-micro block uppercase ${p.isHuman ? "text-[color:var(--owner-1)]" : "text-muted-foreground"}`}>
                {out ? "OUT" : `${t.countries} ${t.countries === 1 ? "COUNTRY" : "COUNTRIES"} · ${soldiersText(t.soldiers)}`}
              </span>
              {profile ? (
                <span data-testid="profile" className="t-micro cut-sm w-fit px-1.5 py-px uppercase tracking-[0.08em] text-muted-foreground [--cut-border:var(--line-strong)] [--cut-fill:var(--surface-1)]">
                  {profile}
                </span>
              ) : null}
              <span data-testid="last-move" className="t-small min-w-0 truncate text-muted-foreground">
                {out ? "Eliminated" : lastMoveOf(events, game, p.id)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
