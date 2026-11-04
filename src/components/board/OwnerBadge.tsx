import { initialOf, ownerSlot, type PlayerView } from "@/lib/board";

/**
 * An owner shown without shouting: a small owner-colour dot, a neutral chip with the initial, and the name (YOU for the
 * human). The colour is only the dot, and it is never the only signal: the initial and the name say it too.
 */
export function OwnerBadge({ players, ownerId }: { players: readonly PlayerView[]; ownerId: string }) {
  const player = players.find((p) => p.id === ownerId);
  const name = player?.name ?? "?";
  const slot = Math.max(0, ownerSlot(players, ownerId));
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" data-owner={ownerId}>
      <span aria-hidden="true" style={{ backgroundColor: `var(--owner-${slot + 1})` }} className="size-2 shrink-0" />
      <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center bg-surface-3 font-mono text-xs font-semibold text-text">
        {initialOf(name)}
      </span>
      <span className="t-micro truncate uppercase tracking-[0.06em] text-text">{player?.isHuman ? "You" : name}</span>
    </span>
  );
}
