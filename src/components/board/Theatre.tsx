import { Flag } from "@/components/newgame/Flag";
import { soldiersText } from "@/lib/newGame";
import type { Display, GameView } from "@/lib/board";
import type { Pickable } from "./useCommand";
import { OwnerBadge } from "./OwnerBadge";

/**
 * The BOARD picker (DESIGN.md 9.35): the ten countries as compact cards in ONE list with two labelled groups, "YOUR COUNTRIES (attack from)" and
 * "ENEMY COUNTRIES (targets)". Each card shows the flag, name, owner (colour + initial + name) and soldiers, from the display state. This is the
 * only place the person clicks to choose a country. While choosing, the valid cards are lit and say what choosing them does (in words, not colour
 * alone), and every card that is not a valid choice is dimmed and cannot be pressed. Countries in the attack being fought carry an ATK or DEF tag.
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
  const ownerOf = (code: string, fallback: string) => display.countries[code]?.ownerId ?? fallback;
  const mineList = game.countries.filter((c) => ownerOf(c.code, c.ownerId) === game.humanPlayerId);
  const enemyList = game.countries.filter((c) => ownerOf(c.code, c.ownerId) !== game.humanPlayerId);

  const card = (c: GameView["countries"][number]) => {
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
          <span className="min-w-0 flex-1 truncate font-mono text-sm uppercase tracking-[0.04em] text-text">{c.name}</span>
          <span className="font-mono text-sm tabular-nums text-text">{soldiersText(now.soldiers)}</span>
        </span>
        <span className="flex items-center justify-between gap-2">
          <OwnerBadge players={game.players} ownerId={now.ownerId} />
          {role ? (
            <span className="t-micro shrink-0 font-semibold uppercase tracking-[0.08em] text-text" data-testid="card-role">▷ {role}</span>
          ) : tag || isFrom || isTo ? (
            <span className="t-micro shrink-0 font-semibold uppercase tracking-[0.08em] text-orange" data-testid="card-tag">{isFrom || isTo ? `▶ ${isFrom ? "From" : toLabel} · selected` : tag}</span>
          ) : null}
        </span>
      </>
    );
    return (
      <li
        key={c.code}
        data-code={c.code}
        data-owner={now.ownerId}
        data-group={mine ? "mine" : "enemy"}
        data-selected={chosenNow ? "true" : undefined}
        data-pick={pick ?? undefined}
        className={`cut-sm min-w-0 ${edge} ${fill} ${pick === "invalid" ? "opacity-40" : ""}`}
      >
        {pick ? (
          <button
            type="button"
            disabled={pick === "invalid"}
            aria-pressed={isFrom || isTo}
            onClick={() => onPick?.(c.code)}
            className="flex min-h-11 w-full cursor-pointer flex-col gap-1 p-2 text-left outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-grey disabled:cursor-not-allowed"
          >
            {body}
          </button>
        ) : (
          <div className="flex min-h-11 flex-col gap-1 p-2">{body}</div>
        )}
      </li>
    );
  };

  const heading = (id: string, text: string, count: number) => (
    <li key={id} role="presentation" data-group-label={id} className="col-span-full mt-1 first:mt-0">
      <h3 className="t-micro font-semibold uppercase tracking-[0.08em] text-text">
        {text} <span className="text-muted-foreground">({count})</span>
      </h3>
    </li>
  );

  return (
    <ul aria-label="Countries" className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-1">
      {heading("mine", "YOUR COUNTRIES (attack from)", mineList.length)}
      {mineList.map(card)}
      {heading("enemy", "ENEMY COUNTRIES (targets)", enemyList.length)}
      {enemyList.map(card)}
    </ul>
  );
}
