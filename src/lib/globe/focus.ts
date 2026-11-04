// What the globe is looking at (the highlight logic). Pure: it reads what the board already knows (the person's choices, the
// attack in progress, the events shown so far) and says which country to turn to, who attacks it and what kind of moment it
// is. It decides no rule and nothing about who owns what.

import type { BoardEvent } from "../board";
import { previousOwners } from "../gameGuide";

export type FocusKind = "pick" | "battle" | "conquest";

export interface GlobeFocus {
  /** A new key means a new moment: the globe turns and the rings start again. The same key changes nothing. */
  key: string;
  kind: FocusKind;
  /** The country the globe turns to and rings. */
  target: string;
  /** The country the arc starts from, or null when the attacker is not chosen yet. */
  attacker: string | null;
  /** For a conquest: the player who now owns the target (so the flash can use their colour). */
  newOwnerId?: string;
}

export interface FocusInput {
  /** What the person has picked on the cards (attack mode only matters). */
  selection: { mode: "attack" | "transfer" | "reinforce" | null; from: string | null; to: string | null };
  /** The attack the person has in progress, from the game view. */
  activeAttack: { attackerCode: string; defenderCode: string } | null;
  /** The events shown so far (oldest first). */
  events: readonly BoardEvent[];
  /** The owner's in-game player id, or null for a spectator. */
  humanId: string | null;
  /** Who owns a country in the picture now. */
  ownerOf: (code: string) => string | undefined;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

/**
 * Priority: (1) the person has picked an attack target; (2) the person's own attack is in progress; (3) the newest event is a
 * rival's attack or conquest. For the owner only attacks ON their countries (and their own) draw the globe's attention; a
 * spectator sees every attack. Anything else: null (the globe just drifts).
 */
export function globeFocus(i: FocusInput): GlobeFocus | null {
  if (i.selection.mode === "attack" && i.selection.to) {
    return { key: `pick:${i.selection.from ?? "-"}>${i.selection.to}`, kind: "pick", target: i.selection.to, attacker: i.selection.from };
  }
  if (i.activeAttack) {
    return { key: `attack:${i.activeAttack.attackerCode}>${i.activeAttack.defenderCode}`, kind: "battle", target: i.activeAttack.defenderCode, attacker: i.activeAttack.attackerCode };
  }
  const last = i.events[i.events.length - 1];
  if (!last) return null;
  const spectating = i.humanId === null;
  if (last.type === "attack_started" || last.type === "battle_round") {
    const attacker = str(last.payload.attackerCode);
    const target = str(last.payload.defenderCode);
    if (!attacker || !target) return null;
    const mine = last.actorId === i.humanId || i.ownerOf(target) === i.humanId;
    if (!spectating && !mine) return null;
    let started = last;
    for (let k = i.events.length - 1; k >= 0; k--) {
      if (i.events[k].type === "attack_started") {
        started = i.events[k];
        break;
      }
    }
    return { key: `attack#${started.seq}`, kind: "battle", target, attacker };
  }
  if (last.type === "conquest") {
    const attacker = str(last.payload.attackerCode);
    const target = str(last.payload.defenderCode);
    if (!attacker || !target) return null;
    const was = previousOwners(i.events).get(last.seq);
    const mine = last.actorId === i.humanId || was === i.humanId;
    if (!spectating && !mine) return null;
    return { key: `conquest#${last.seq}`, kind: "conquest", target, attacker, newOwnerId: str(last.payload.newOwnerId) ?? undefined };
  }
  return null;
}
