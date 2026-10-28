import type { NewEvent } from "../ports/records";
import { AI_CALLS_RESERVED_FOR_KEY_MOMENTS, MAX_AI_CALLS_PER_GAME } from "./limits";
import { isKeyMoment, type CommentaryFacts, type GameStory } from "./facts";

// Decides, BEFORE a move is saved, which of its events get a commentary line and whether each is an AI line or a
// template line. The number of AI lines is saved on the game in the same transaction as the move, so the per-game cap
// is kept without ever reading events. Pure: no database, no network.
//
// Which events get a line (the rest get none):
//   - every dice round of a battle the human is in (attacking or defending)      routine
//   - the end of any attack that was stopped or failed (one line for the attack)  routine
//   - every conquest, every elimination, the end of the game                      key moment (draws on the reserve)

export interface PlanContext {
  humanPlayerId: string;
  /** The AI calls this game has used so far (the counter on the game). */
  aiCallsUsed: number;
  /** False when there is no Gemini key/model: every line is then a template line and nothing is counted. */
  aiEnabled: boolean;
  countryName(code: string): string;
  /** The human is "the human player"; an NPC is its country's name. Never the human's display name. */
  playerLabel(playerId: string): string;
}

export interface PlannedLine {
  /** Index into the events passed to `plan`. */
  eventIndex: number;
  facts: CommentaryFacts;
  mode: "ai" | "template";
}

export interface CommentaryPlan {
  lines: PlannedLine[];
  /** How many of the lines are AI lines: this is added to the game's counter in the same save. */
  aiCalls: number;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/** A story as `buildGameStory` wrote it into the game_over payload; anything else is ignored. */
function isStory(v: unknown): v is GameStory {
  const s = v as GameStory | null;
  return !!s && typeof s === "object" && typeof s.humanCountry === "string" && typeof s.attacks === "number" && Array.isArray(s.conquests) && Array.isArray(s.eliminations);
}
const str = (v: unknown): string => (typeof v === "string" ? v : "");

interface AttackTally {
  rounds: number;
  attackerLosses: number;
  defenderLosses: number;
}

export class CommentaryPlanner {
  plan(events: readonly NewEvent[], ctx: PlanContext): CommentaryPlan {
    const candidates: { eventIndex: number; facts: CommentaryFacts }[] = [];
    const tallies = new Map<string, AttackTally>(); // by "attacker>defender", for the rounds seen in this same save

    events.forEach((event, eventIndex) => {
      const p = event.payload;
      const pair = `${str(p.attackerCode)}>${str(p.defenderCode)}`;
      if (event.type === "attack_started") tallies.set(pair, { rounds: 0, attackerLosses: 0, defenderLosses: 0 }); // a new attack starts a new count
      if (event.type === "battle_round") {
        const t = tallies.get(pair) ?? { rounds: 0, attackerLosses: 0, defenderLosses: 0 };
        t.rounds += 1;
        t.attackerLosses += num(p.attackerLosses);
        t.defenderLosses += num(p.defenderLosses);
        tallies.set(pair, t);

        const humanIs = event.actorId === ctx.humanPlayerId ? "attacker" : str(p.defenderOwnerId) === ctx.humanPlayerId ? "defender" : null;
        if (humanIs) {
          const outcome = str(p.outcome);
          candidates.push({
            eventIndex,
            facts: {
              kind: "round",
              attackerName: ctx.countryName(str(p.attackerCode)),
              defenderName: ctx.countryName(str(p.defenderCode)),
              attackerDice: numberList(p.attackerDice),
              defenderDice: numberList(p.defenderDice),
              attackerLosses: num(p.attackerLosses),
              defenderLosses: num(p.defenderLosses),
              attackerSoldiersAfter: num(p.attackerSoldiersAfter),
              defenderSoldiersAfter: num(p.defenderSoldiersAfter),
              outcome: outcome === "conquered" || outcome === "failed" ? outcome : "continue",
              humanIs,
            },
          });
        }
      } else if (event.type === "attack_stopped") {
        const t = tallies.get(pair);
        candidates.push({
          eventIndex,
          facts: {
            kind: "attack_end",
            attackerName: ctx.countryName(str(p.attackerCode)),
            defenderName: ctx.countryName(str(p.defenderCode)),
            result: p.reason === "failed" ? "failed" : "stopped",
            ...(t ? { rounds: t.rounds, attackerLosses: t.attackerLosses, defenderLosses: t.defenderLosses } : {}),
          },
        });
      } else if (event.type === "conquest") {
        const t = tallies.get(pair);
        candidates.push({
          eventIndex,
          facts: {
            kind: "conquest",
            attackerName: ctx.countryName(str(p.attackerCode)),
            defenderName: ctx.countryName(str(p.defenderCode)),
            bonusSoldiers: num(p.bonusSoldiers),
            ...(t ? { rounds: t.rounds, attackerLosses: t.attackerLosses, defenderLosses: t.defenderLosses } : {}),
          },
        });
      } else if (event.type === "player_eliminated") {
        candidates.push({
          eventIndex,
          facts: { kind: "elimination", eliminatedLabel: ctx.playerLabel(str(p.playerId)), byLabel: ctx.playerLabel(str(p.byPlayerId)) },
        });
      } else if (event.type === "game_over") {
        const winnerId = typeof p.winnerId === "string" ? p.winnerId : null;
        candidates.push({
          eventIndex,
          facts: {
            kind: "game_over",
            outcome: p.status === "won" ? "won" : "lost",
            winnerLabel: winnerId ? ctx.playerLabel(winnerId) : null,
            rounds: event.round,
            ...(p.resigned === true ? { resigned: true } : {}),
            ...(isStory(p.story) ? { story: p.story } : {}),
          },
        });
      }
    });

    let used = Math.max(0, ctx.aiCallsUsed);
    let aiCalls = 0;
    const lines: PlannedLine[] = candidates.map(({ eventIndex, facts }) => {
      const ceiling = isKeyMoment(facts) ? MAX_AI_CALLS_PER_GAME : MAX_AI_CALLS_PER_GAME - AI_CALLS_RESERVED_FOR_KEY_MOMENTS;
      const ai = ctx.aiEnabled && used < ceiling;
      if (ai) {
        used += 1;
        aiCalls += 1;
      }
      return { eventIndex, facts, mode: ai ? "ai" : "template" };
    });
    return { lines, aiCalls };
  }
}

function numberList(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isFinite(x)) : [];
}
