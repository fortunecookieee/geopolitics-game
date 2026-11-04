import { Flag } from "@/components/newgame/Flag";
import { soldiersText } from "@/lib/newGame";
import type { Display, GameView } from "@/lib/board";
import type { Pickable } from "./useCommand";
import { OwnerBadge } from "./OwnerBadge";

/**
 * The ten countries as cards: flag, name, owner (colour + initial + name), soldiers. Everything shown is the display state.
 * While the person is choosing, the cards become buttons: Tab to one, Enter (or Space) chooses it; countries that cannot be
 * chosen for the action are disabled. While choosing, the valid cards are lit and say what choosing them does (in words, not
 * colour alone) and every card that is not a valid choice is dimmed and cannot be pressed. Countries in the attack being
 * fought carry an ATK or DEF tag.
 */
export function Theatre({
  game,
  display,
  selectable,
  roleOf,
  onPick,
  chosen,
  toLabel = "To",
}: {
  game: GameView;
  display: Display;
  selectable?: (code: string) => Pickable;
  /** What choosing a valid card would do ("Target", "Attack from" ...); shown on the card in words. */
  roleOf?: (code: string) => string | null;
  onPick?: (code: string) => void;
  chosen?: { from: string | null; to: string | null };
  /** What the second choice is called: Target (attack), To (transfer) or Place here (reinforce). */
  toLabel?: string;
}) {
  return (
    <ul aria-label="Countries" className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
      {game.countries.map((c) => {
        const now = display.countries[c.code] ?? { ownerId: c.ownerId, soldiers: c.soldiers };
        const mine = now.ownerId === game.humanPlayerId;
        const pick = selectable?.(c.code) ?? null;
        const role = pick === "valid" ? (roleOf?.(c.code) ?? null) : null;
        const isFrom = chosen?.from === c.code;
        const isTo = chosen?.to === c.code;
        const tag = game.activeAttack?.attackerCode === c.code ? "ATK" : game.activeAttack?.defenderCode === c.code ? "DEF" : null;
        const chosenNow = isFrom || isTo;
        const lit = pick === "valid" && !chosenNow;
        const edge = isFrom ? "[--cut-border:var(--phosphor)]" : isTo ? "[--cut-border:var(--orange)]" : lit ? (role === "Target" || role === "Place here" || role === "Move to" ? "[--cut-border:var(--orange)]" : "[--cut-border:var(--phosphor)]") : mine ? "[--cut-border:var(--owner-1)]" : "[--cut-border:var(--line-strong)]";
        const fill = chosenNow ? "[--cut-fill:var(--surface-3)]" : "[--cut-fill:var(--surface-2)]";
        const body = (
          <>
            <span className="flex items-center gap-2">
              <Flag code={c.code} name={c.name} />
              <span className="min-w-0 truncate font-mono text-sm uppercase tracking-[0.04em] text-text">{c.name}</span>
            </span>
            <OwnerBadge players={game.players} ownerId={now.ownerId} />
            <span className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm tabular-nums text-text">{soldiersText(now.soldiers)}</span>
              {role ? (
                <span className="t-micro font-semibold uppercase tracking-[0.08em] text-text" data-testid="card-role">▷ {role}</span>
              ) : tag || isFrom || isTo ? (
                <span className="t-micro font-semibold uppercase tracking-[0.08em] text-orange" data-testid="card-tag">{isFrom || isTo ? `▶ ${isFrom ? "From" : toLabel} · selected` : tag}</span>
              ) : null}
            </span>
          </>
        );
        return (
          <li
            key={c.code}
            data-code={c.code}
            data-owner={now.ownerId}
            data-selected={chosenNow ? "true" : undefined}
            data-pick={pick ?? undefined}
            className={`cut-sm min-w-0 lg:min-h-24 ${edge} ${fill} ${pick === "invalid" ? "opacity-40" : ""}`}
          >
            {pick ? (
              <button
                type="button"
                disabled={pick === "invalid"}
                aria-pressed={isFrom || isTo}
                onClick={() => onPick?.(c.code)}
                className="flex min-h-11 w-full cursor-pointer flex-col gap-1 p-2 text-left lg:min-h-24 lg:gap-2 lg:p-3 outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-grey disabled:cursor-not-allowed"
              >
                {body}
              </button>
            ) : (
              <div className="flex min-h-11 flex-col gap-1 p-2 lg:min-h-24 lg:gap-2 lg:p-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
