import { initialOf, ownerSlot, type PlayerView } from "@/lib/board";

/** An owner shown three ways at once, never by colour alone: the owner colour, the initial and (for the human) YOU. */
export function OwnerBadge({ players, ownerId }: { players: readonly PlayerView[]; ownerId: string }) {
  const player = players.find((p) => p.id === ownerId);
  const name = player?.name ?? "?";
  const slot = Math.max(0, ownerSlot(players, ownerId));
  return (
    <span className="inline-flex items-center gap-1.5" data-owner={ownerId}>
      <span
        aria-hidden="true"
        style={{ backgroundColor: `var(--owner-${slot + 1})` }}
        className="flex size-5 shrink-0 items-center justify-center font-mono text-xs font-semibold text-on-fill"
      >
        {initialOf(name)}
      </span>
      <span className="t-micro truncate uppercase tracking-[0.06em] text-text">{player?.isHuman ? "You" : name}</span>
    </span>
  );
}
