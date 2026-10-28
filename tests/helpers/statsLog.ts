import type { BoardEvent } from "@/lib/board";

// A small hand-made game log with answers worked out by hand (see tests/gameStats.test.ts).
// Three players: p0 (the human, owns AA), p1 (BB), p2 (CC).
let seq = 0;
const e = (type: string, round: number, actorId: string | null, payload: Record<string, unknown> = {}): BoardEvent => ({ seq: ++seq, type, round, actorId, payload, createdAt: "" });
const w = (winner: "attacker" | "defender" | "tie") => ({ attackerDie: 1, defenderDie: 1, winner });

export function smallLog(): BoardEvent[] {
  seq = 0;
  return [
    e("game_created", 1, null, {
      players: [{ id: "p0", name: "Ada", isHuman: true }, { id: "p1", name: "Brazil" }, { id: "p2", name: "Chile" }],
      countries: [{ code: "AA", ownerId: "p0" }, { code: "BB", ownerId: "p1" }, { code: "CC", ownerId: "p2" }],
    }),
    e("turn_started", 1, "p0", { playerId: "p0" }),
    // round 2: p0 attacks BB and conquers it
    e("turn_started", 2, "p0", { playerId: "p0" }),
    e("attack_started", 2, "p0", { attackerCode: "AA", defenderCode: "BB" }),
    e("battle_round", 2, "p0", { attackerCode: "AA", defenderCode: "BB", defenderOwnerId: "p1", pairings: [w("attacker"), w("tie")], attackerLosses: 0, defenderLosses: 1 }),
    e("battle_round", 2, "p0", { attackerCode: "AA", defenderCode: "BB", defenderOwnerId: "p1", pairings: [w("defender")], attackerLosses: 1, defenderLosses: 0 }),
    e("battle_round", 2, "p0", { attackerCode: "AA", defenderCode: "BB", defenderOwnerId: "p1", pairings: [w("attacker")], attackerLosses: 0, defenderLosses: 1 }),
    e("conquest", 2, "p0", { attackerCode: "AA", defenderCode: "BB", newOwnerId: "p0" }),
    // round 3: p2 attacks AA and stops; p0 attacks CC and fails
    e("turn_started", 3, "p2", { playerId: "p2" }),
    e("attack_started", 3, "p2", { attackerCode: "CC", defenderCode: "AA" }),
    e("battle_round", 3, "p2", { attackerCode: "CC", defenderCode: "AA", defenderOwnerId: "p0", pairings: [w("attacker"), w("attacker")], attackerLosses: 0, defenderLosses: 2 }),
    e("attack_stopped", 3, "p2", { reason: "stopped" }),
    e("turn_started", 3, "p0", { playerId: "p0" }),
    e("attack_started", 3, "p0", { attackerCode: "AA", defenderCode: "CC" }),
    e("battle_round", 3, "p0", { attackerCode: "AA", defenderCode: "CC", defenderOwnerId: "p2", pairings: [w("defender")], attackerLosses: 1, defenderLosses: 0 }),
    e("attack_stopped", 3, "p0", { reason: "failed" }),
  ];
}
