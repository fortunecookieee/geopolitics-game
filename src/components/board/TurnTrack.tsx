import { Flag } from "@/components/newgame/Flag";
import { initialOf, ownerSlot, type Display, type GameView } from "@/lib/board";

/**
 * The turn-order track under "ROUND N": one small cut-corner badge per player in turn order, holding their flag. The player
 * whose turn it is is lit (phosphor edge) and a little larger; a player with no countries is dimmed with a strike through
 * the badge; the person is marked YOU. The owner colour is only a small dot in the badge's corner, and every state is also
 * in the words a screen reader hears.
 */
export function TurnTrack({ game, display, homes, finished }: { game: GameView; display: Display; homes: Record<string, string>; finished: boolean }) {
  const holds = (id: string) => Object.values(display.countries).some((c) => c.ownerId === id);
  return (
    <div className="mt-2 md:mt-3" data-testid="turn-track-block">
      <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">Turn order</p>
      <ol aria-label="Turn order" data-testid="turn-track" className="mt-1.5 flex flex-wrap items-end gap-x-2 gap-y-1.5">
        {game.players.map((p) => {
          const current = !finished && p.id === display.currentPlayerId;
          const out = !holds(p.id);
          const home = homes[p.id];
          return (
            <li
              key={p.id}
              data-player={p.id}
              data-current={current ? "true" : "false"}
              data-out={out ? "true" : "false"}
              data-human={p.isHuman ? "true" : "false"}
              aria-current={current ? "true" : undefined}
              className={`flex w-10 flex-col items-center gap-0.5 ${current ? "w-12" : ""} ${out ? "opacity-40" : ""}`}
            >
              <span
                className={`cut-sm relative flex items-center justify-center [--cut-fill:var(--surface-2)] [--cut:4px] ${current ? "p-1.5 [--cut-border:var(--phosphor)]" : "p-1 [--cut-border:var(--line-strong)]"}`}
              >
                {home ? (
                  <Flag code={home} name={p.name} className={current ? "h-7 w-10" : "h-5 w-7"} />
                ) : (
                  <span aria-hidden="true" className={`flex items-center justify-center bg-surface-3 font-mono text-xs text-text ${current ? "h-7 w-10" : "h-5 w-7"}`}>
                    {initialOf(p.name)}
                  </span>
                )}
                <span aria-hidden="true" style={{ backgroundColor: `var(--owner-${Math.max(0, ownerSlot(game.players, p.id)) + 1})` }} className="absolute bottom-0.5 left-0.5 size-1.5" />
                {out ? (
                  <span aria-hidden="true" data-testid="strike" className="pointer-events-none absolute inset-0 flex items-center">
                    <span className="h-0.5 w-full -rotate-[20deg] bg-grey" />
                  </span>
                ) : null}
              </span>
              <span aria-hidden="true" className="t-micro h-3 font-semibold uppercase leading-3 tracking-[0.08em] text-text">
                {p.isHuman ? "You" : ""}
              </span>
              <span className="sr-only">
                {p.isHuman ? `${p.name}, you` : p.name}
                {current ? ", playing now" : ""}
                {out ? ", eliminated" : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
