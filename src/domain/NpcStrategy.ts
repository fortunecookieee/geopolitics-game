import type { Game } from "./Game";

// How an NPC chooses what to do on its turn. Phase 6 replaces `PassiveNpcStrategy` with the real scoring brain.
// The strategy only PLANS; it never changes the game. `NpcTurnService` carries the plan out, one rule-checked step
// at a time, and records an event for each step, with `reason` shown next to the decision.

export interface NpcTurnPlan {
  /** One sentence that says why, shown to everyone. Never empty. */
  reason: string;
  /** Where to place this turn's reinforcements (must add up to at most the allowance). */
  reinforcements: { code: string; count: number }[];
  /** Soldiers to move between this NPC's own countries before attacking. */
  transfers: { from: string; to: string; count: number }[];
  /** The turn's one attack (fought until it is won, lost, or the safety limit is reached), or null for none. */
  attack: { from: string; to: string } | null;
  /** If the attack conquers, how many extra soldiers to move in from the attacking country. */
  extraOnConquest: number;
}

export interface NpcStrategy {
  /** Plans the current player's turn. `game` is a private copy: changing it changes nothing real. */
  planTurn(game: Game): NpcTurnPlan;
}

/**
 * A stand-in until Phase 6: puts the reinforcements on the NPC's weakest country and never attacks.
 * Enough to prove the turn cycle works, and it never ends a game by itself.
 */
export class PassiveNpcStrategy implements NpcStrategy {
  planTurn(game: Game): NpcTurnPlan {
    const owned = game.countriesOwnedBy(game.currentPlayerId);
    const weakest = [...owned].sort((a, b) => a.soldiers - b.soldiers || a.code.localeCompare(b.code))[0];
    const count = game.pendingReinforcements;
    return {
      reason: count > 0 ? `Strengthening ${weakest.name}, the weakest country, and holding position.` : "Holding position this turn.",
      reinforcements: count > 0 ? [{ code: weakest.code, count }] : [],
      transfers: [],
      attack: null,
      extraOnConquest: 0,
    };
  }
}
