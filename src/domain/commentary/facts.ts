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
  | { kind: "game_over"; outcome: "won" | "lost"; winnerLabel: string | null; rounds: number; resigned?: boolean; story?: GameStory };

/**
 * How a finished game went, boiled down from its own public event log (country names and rounds only). When it is
 * present on a game_over fact, the line written for that event is the end-of-game summary instead of one short remark.
 */
export interface GameStory {
  /** The country the human started with. */
  humanCountry: string;
  /** How many attacks were fought in the whole game. */
  attacks: number;
  /** Conquests in order, by whom ("the human player" or an NPC's country) and which country; capped at MAX_STORY_ITEMS. */
  conquests: { round: number; by: string; country: string }[];
  /** Players put out of the game, in order; capped at MAX_STORY_ITEMS. */
  eliminations: { round: number; player: string; by: string }[];
}

/** The most conquests and eliminations a story keeps (the first ones), so the event stays small and the prompt short. */
export const MAX_STORY_ITEMS = 14;

export type CommentaryKind = CommentaryFacts["kind"];

/** Conquests, eliminations and the end of the game: these draw on the reserved part of a game's AI calls. */
export function isKeyMoment(facts: CommentaryFacts): boolean {
  return facts.kind === "conquest" || facts.kind === "elimination" || facts.kind === "game_over";
}
