import { DiceRoller } from "@/domain/DiceRoller";
import type { Game } from "@/domain/Game";
import type { NpcStrategy, NpcTurnPlan } from "@/domain/NpcStrategy";

// TEST HELPERS ONLY. The real NPC brain is Phase 6; these just drive the turn cycle in different ways.

/** Always gives the attacker 6s and the defender 1s, so every attacker die wins. */
export class RiggedDice extends DiceRoller {
  private attackerTurn = false;
  override roll(count: number): number[] {
    this.attackerTurn = !this.attackerTurn; // the engine rolls the attacker's dice first, then the defender's
    return Array.from({ length: count }, () => (this.attackerTurn ? 6 : 1));
  }
}

/** Every attacker die loses: the attacker is ground down to 1 soldier. */
export class DoomedDice extends DiceRoller {
  private attackerTurn = false;
  override roll(count: number): number[] {
    this.attackerTurn = !this.attackerTurn;
    return Array.from({ length: count }, () => (this.attackerTurn ? 1 : 6));
  }
}

/** Reinforces its strongest country and attacks the weakest enemy country from it, every turn. */
export class AggressiveNpc implements NpcStrategy {
  planTurn(game: Game): NpcTurnPlan {
    const me = game.currentPlayerId;
    const mine = game.countriesOwnedBy(me);
    const strongest = [...mine].sort((a, b) => b.soldiers - a.soldiers || a.code.localeCompare(b.code))[0];
    const enemies = game.countries().filter((c) => c.ownerId !== me);
    const weakest = [...enemies].sort((a, b) => a.soldiers - b.soldiers || a.code.localeCompare(b.code))[0];
    const allowance = game.pendingReinforcements;
    const soldiersAfter = strongest.soldiers + allowance;
    return {
      reason: `Attacking ${weakest.name}, the weakest country, from ${strongest.name}.`,
      reinforcements: allowance > 0 ? [{ code: strongest.code, count: allowance }] : [],
      transfers: [],
      attack: soldiersAfter >= 2 && weakest ? { from: strongest.code, to: weakest.code } : null,
      extraOnConquest: 1,
    };
  }
}

/** Behaves like the passive stand-in, but throws on the Nth NPC turn it is asked to plan (a crash mid-chain). */
export class CrashingNpc implements NpcStrategy {
  planned = 0;
  crashOn: number | null;
  constructor(crashOn: number | null, private readonly inner: NpcStrategy) {
    this.crashOn = crashOn;
  }
  planTurn(game: Game): NpcTurnPlan {
    this.planned += 1;
    if (this.crashOn !== null && this.planned === this.crashOn) throw new Error("the server stopped half-way");
    return this.inner.planTurn(game);
  }
}
