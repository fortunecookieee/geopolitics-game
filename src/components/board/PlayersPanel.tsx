import { Flag } from "@/components/newgame/Flag";
import { soldiersText } from "@/lib/newGame";
import type { Display, GameView } from "@/lib/board";
import { OwnerBadge } from "./OwnerBadge";

/** The ten players: flag of their own country, owner badge, how many countries and soldiers they hold now (the human in the first owner colour). */
export function PlayersPanel({ game, display, homes }: { game: GameView; display: Display; homes: Record<string, string> }) {
  const totals = (id: string) => {
    const owned = Object.values(display.countries).filter((c) => c.ownerId === id);
    return { countries: owned.length, soldiers: owned.reduce((sum, c) => sum + c.soldiers, 0) };
  };
  return (
    <ul aria-label="Players" className="flex flex-col gap-2">
      {game.players.map((p) => {
        const t = totals(p.id);
        const out = t.countries === 0;
        return (
          <li key={p.id} data-player={p.id} aria-current={display.currentPlayerId === p.id ? "true" : undefined} className={`flex min-h-11 items-center gap-2 border-l-2 pl-2 ${p.isHuman ? "border-l-[var(--owner-1)]" : "border-l-transparent"} ${display.currentPlayerId === p.id ? "bg-surface-2" : ""}`}>
            {homes[p.id] ? <Flag code={homes[p.id]} name={p.name} /> : null}
            <span className="min-w-0 grow">
              <OwnerBadge players={game.players} ownerId={p.id} />
              <span className={`t-micro block uppercase ${p.isHuman ? "text-[color:var(--owner-1)]" : "text-muted-foreground"}`}>
                {out ? "OUT" : `${t.countries} ${t.countries === 1 ? "COUNTRY" : "COUNTRIES"} · ${soldiersText(t.soldiers)}`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
