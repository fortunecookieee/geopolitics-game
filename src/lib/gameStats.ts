// Game statistics (the bonus feature, BONUS_FEATURES.md). A pure function over the saved events: it reads what the
// server recorded and adds up, so it needs no clock, no random numbers, no network and no extra storage. The same events
// always give the same numbers. It never rolls a die or decides a fight; it only counts the ones already recorded.
import type { BoardEvent } from "@/lib/board";

/** Fair six-sided dice: for one pair of dice the attacker wins 15 times in 36, ties 6, and the defender wins 15 (src/domain/DiceRoller.ts DIE_SIDES). */
const DIE_SIDES = 6;
export const PAIR_WIN_CHANCE = (DIE_SIDES - 1) / (2 * DIE_SIDES);

export interface PlayerStats {
  playerId: string;
  attacksWon: number;
  attacksLost: number;
  attacksStopped: number;
  /** Dice pairs this player rolled for (as attacker or as defender), and how many of them they won. */
  dicePairs: number;
  diceWins: number;
  /** Pairs won that pure chance predicts: dicePairs x 15/36. */
  expectedWins: number;
  soldiersLost: number;
  conquests: number;
}

export interface TerritoryPoint {
  round: number;
  /** Countries held by each player at the end of that round. */
  counts: Record<string, number>;
}

export interface GameStats {
  /** The highest round seen in the events. */
  rounds: number;
  battleRounds: number;
  players: PlayerStats[];
  territory: TerritoryPoint[];
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function blank(playerId: string): PlayerStats {
  return { playerId, attacksWon: 0, attacksLost: 0, attacksStopped: 0, dicePairs: 0, diceWins: 0, expectedWins: 0, soldiersLost: 0, conquests: 0 };
}

export function computeGameStats(events: readonly BoardEvent[]): GameStats {
  const owner = new Map<string, string>();
  const stats = new Map<string, PlayerStats>();
  const get = (id: string) => {
    let s = stats.get(id);
    if (!s) {
      s = blank(id);
      stats.set(id, s);
    }
    return s;
  };

  const created = events.find((e) => e.type === "game_created");
  if (created) {
    const players = Array.isArray(created.payload.players) ? (created.payload.players as { id?: unknown }[]) : [];
    for (const p of players) if (typeof p.id === "string") get(p.id);
    const countries = Array.isArray(created.payload.countries) ? (created.payload.countries as { code?: unknown; ownerId?: unknown }[]) : [];
    for (const c of countries) if (typeof c.code === "string" && typeof c.ownerId === "string") owner.set(c.code, get(c.ownerId).playerId);
  }

  const counts = () => {
    const out: Record<string, number> = Object.fromEntries([...stats.keys()].map((id) => [id, 0]));
    for (const id of owner.values()) out[id] = (out[id] ?? 0) + 1;
    return out;
  };

  let rounds = 0;
  let battleRounds = 0;
  const territory: TerritoryPoint[] = [];
  let openRound = created ? created.round : 0;
  const closeRound = () => {
    if (openRound > 0 && created) territory.push({ round: openRound, counts: counts() });
  };

  for (const e of events) {
    if (created && e.round !== openRound && e.round > openRound) {
      closeRound();
      openRound = e.round;
    }
    rounds = Math.max(rounds, e.round);
    const p = e.payload;
    switch (e.type) {
      case "battle_round": {
        battleRounds++;
        const attacker = e.actorId;
        const defender = str(p.defenderOwnerId) ?? owner.get(str(p.defenderCode) ?? "") ?? null;
        const pairings = Array.isArray(p.pairings) ? (p.pairings as { winner?: unknown }[]) : [];
        if (attacker) {
          const a = get(attacker);
          a.dicePairs += pairings.length;
          a.diceWins += pairings.filter((x) => x.winner === "attacker").length;
          a.expectedWins += pairings.length * PAIR_WIN_CHANCE;
          a.soldiersLost += num(p.attackerLosses);
        }
        if (defender) {
          const d = get(defender);
          d.dicePairs += pairings.length;
          d.diceWins += pairings.filter((x) => x.winner === "defender").length;
          d.expectedWins += pairings.length * PAIR_WIN_CHANCE;
          d.soldiersLost += num(p.defenderLosses);
        }
        break;
      }
      case "conquest": {
        const newOwner = str(p.newOwnerId) ?? e.actorId;
        const code = str(p.defenderCode);
        if (newOwner) {
          const a = get(newOwner);
          a.attacksWon++;
          a.conquests++;
          if (code) owner.set(code, a.playerId);
        }
        break;
      }
      case "attack_stopped": {
        if (e.actorId) {
          const a = get(e.actorId);
          if (p.reason === "failed") a.attacksLost++;
          else a.attacksStopped++;
        }
        break;
      }
      default:
        break;
    }
  }
  closeRound();

  return { rounds, battleRounds, players: [...stats.values()], territory };
}

/** Dice luck: pairs won minus the pairs chance predicts. Positive is lucky. */
export const luckOf = (s: Pick<PlayerStats, "diceWins" | "expectedWins">) => s.diceWins - s.expectedWins;

export function luckText(s: Pick<PlayerStats, "diceWins" | "expectedWins">): string {
  const luck = Math.round(luckOf(s) * 10) / 10;
  return `${luck > 0 ? "+" : ""}${luck.toFixed(1)}`;
}

/** At most `max` rounds for the bars, always including the first and the last, evenly spread in between. */
export function sampleTerritory(points: readonly TerritoryPoint[], max = 16): TerritoryPoint[] {
  if (points.length <= max || max < 2) return [...points];
  const out: TerritoryPoint[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round((i * (points.length - 1)) / (max - 1))]);
  return out;
}
