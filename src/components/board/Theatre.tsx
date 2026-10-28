import { Flag } from "@/components/newgame/Flag";
import { soldiersText } from "@/lib/newGame";
import type { Display, GameView } from "@/lib/board";
import { OwnerBadge } from "./OwnerBadge";

/** The ten countries as cards: flag, name, owner (colour + initial + name), soldiers. Everything shown is the display state. */
export function Theatre({ game, display }: { game: GameView; display: Display }) {
  return (
    <ul aria-label="Countries" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
      {game.countries.map((c) => {
        const now = display.countries[c.code] ?? { ownerId: c.ownerId, soldiers: c.soldiers };
        const mine = now.ownerId === game.humanPlayerId;
        return (
          <li
            key={c.code}
            data-code={c.code}
            data-owner={now.ownerId}
            className={`cut-sm flex min-h-24 min-w-0 flex-col gap-2 p-3 [--cut-border:${mine ? "var(--owner-1)" : "var(--line-strong)"}] [--cut-fill:var(--surface-2)]`}
          >
            <div className="flex items-center gap-2">
              <Flag code={c.code} name={c.name} />
              <h3 className="min-w-0 truncate font-mono text-sm uppercase tracking-[0.04em] text-text">{c.name}</h3>
            </div>
            <OwnerBadge players={game.players} ownerId={now.ownerId} />
            <p className="font-mono text-sm tabular-nums text-text">{soldiersText(now.soldiers)}</p>
          </li>
        );
      })}
    </ul>
  );
}
