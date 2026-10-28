import type { BoardEvent, GameView } from "@/lib/board";

// Fixture states for the board tests. They look like what the server sends; nothing here is computed by the board.

export const CODES = ["ZA", "BR", "JP", "DE", "EG", "AU", "CA", "IN", "FR", "MX"] as const;
export const NAMES = ["South Africa", "Brazil", "Japan", "Germany", "Egypt", "Australia", "Canada", "India", "France", "Mexico"] as const;
export const HUMAN = "p3";

export function makeGame(over: Partial<GameView> = {}): GameView {
  const players = CODES.map((_, i) => ({
    id: `p${i}`,
    name: i === 3 ? "Ada" : NAMES[i],
    isHuman: i === 3,
    eliminated: false,
    countryCount: 1,
  }));
  const soldiers = [1, 2, 3, 4, 5, 1, 2, 6, 7, 9];
  return {
    id: "g1",
    ownerName: "Ada",
    status: "in_progress",
    round: 2,
    currentPlayerId: HUMAN,
    humanPlayerId: HUMAN,
    isHumanTurn: true,
    winnerId: null,
    result: null,
    pendingReinforcements: 0,
    hasAttackedThisTurn: false,
    activeAttack: null,
    conquestPending: false,
    players,
    countries: CODES.map((code, i) => ({ code, name: NAMES[i], soldierValue: soldiers[i], ownerId: `p${i}`, soldiers: soldiers[i] })),
    revision: 5,
    lastSeq: 3,
    ...over,
  };
}

let seq = 0;
export const ev = (type: string, payload: Record<string, unknown> = {}, extra: Partial<BoardEvent> = {}): BoardEvent => ({
  seq: ++seq,
  type,
  round: 2,
  actorId: "p4",
  payload,
  createdAt: "2026-10-28T10:00:00.000Z",
  ...extra,
});
export const resetSeq = (to = 0) => {
  seq = to;
};

/** game_created, turn_started: the history of a fresh game. */
export function history(): BoardEvent[] {
  resetSeq(0);
  return [
    ev("game_created", { countries: CODES.map((code, i) => ({ code, ownerId: `p${i}`, soldiers: 1, soldierValue: 1, flag: "" })) }, { round: 1, actorId: null }),
    ev("turn_started", { playerId: "p4", playerName: "Egypt", reinforcements: 0, countryCount: 1 }, { round: 1 }),
    ev("turn_ended", { playerId: "p4", nextPlayerId: HUMAN }, { round: 1 }),
  ];
}

/** What advance answers with: Egypt (p4) attacks Japan (p2) and conquers it, then it is the human's turn. Soldier numbers are the server's. */
export function npcOutcome(startSeq = 3) {
  resetSeq(startSeq);
  const events = [
    ev("turn_started", { playerId: "p4", playerName: "Egypt", reinforcements: 0, countryCount: 1 }),
    ev("npc_decision", { playerId: "p4", attack: { from: "EG", to: "JP" } }, { reason: "Japan is weak and Egypt has the dice for it." }),
    ev("attack_started", { attackerCode: "EG", defenderCode: "JP", attackerSoldiers: 5, defenderSoldiers: 3 }),
    ev("battle_round", {
      attackerCode: "EG",
      defenderCode: "JP",
      pairings: [
        { attackerDie: 6, defenderDie: 2, winner: "attacker" },
        { attackerDie: 3, defenderDie: 3, winner: "tie" },
      ],
      attackerLosses: 0,
      defenderLosses: 1,
      attackerSoldiersAfter: 5,
      defenderSoldiersAfter: 2,
      outcome: "continue",
    }),
    ev("conquest", { attackerCode: "EG", defenderCode: "JP", newOwnerId: "p4", bonusSoldiers: 2, extraMoved: 0, attackerSoldiersAfter: 4, conqueredSoldiersAfter: 2 }),
    ev("turn_ended", { playerId: "p4", nextPlayerId: HUMAN }),
    ev("turn_started", { playerId: HUMAN, playerName: "Ada", reinforcements: 2, countryCount: 1 }, { actorId: HUMAN }),
  ];
  const final = makeGame({
    lastSeq: startSeq + events.length,
    revision: 9,
    countries: makeGame().countries.map((c) => (c.code === "EG" ? { ...c, soldiers: 4 } : c.code === "JP" ? { ...c, ownerId: "p4", soldiers: 2 } : c)),
  });
  return { game: final, events, revision: 9, moreNpcTurns: false };
}
