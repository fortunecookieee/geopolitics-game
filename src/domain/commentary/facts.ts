// What the commentator is told about: structured game facts only, never free text typed by a person. Names are country
// names from our own country list; the human player is always "the human player" (their chosen display name is never
// used).

export type CommentaryFacts =
  | {
      kind: "round";
      attackerName: string;
      defenderName: string;
      attackerDice: number[];
      defenderDice: number[];
      attackerLosses: number;
      defenderLosses: number;
      attackerSoldiersAfter: number;
      defenderSoldiersAfter: number;
      outcome: "continue" | "conquered" | "failed";
      humanIs: "attacker" | "defender";
    }
  | {
      /** The end of an attack that was stopped or failed. The totals are present when the whole attack is in the same save. */
      kind: "attack_end";
      attackerName: string;
      defenderName: string;
      result: "stopped" | "failed";
      rounds?: number;
      attackerLosses?: number;
      defenderLosses?: number;
    }
  | {
      kind: "conquest";
      attackerName: string;
      defenderName: string;
      bonusSoldiers: number;
      rounds?: number;
      attackerLosses?: number;
      defenderLosses?: number;
    }
  | { kind: "elimination"; eliminatedLabel: string; byLabel: string }
  | { kind: "game_over"; outcome: "won" | "lost"; winnerLabel: string | null; rounds: number };

export type CommentaryKind = CommentaryFacts["kind"];

/** Conquests, eliminations and the end of the game: these draw on the reserved part of a game's AI calls. */
export function isKeyMoment(facts: CommentaryFacts): boolean {
  return facts.kind === "conquest" || facts.kind === "elimination" || facts.kind === "game_over";
}
