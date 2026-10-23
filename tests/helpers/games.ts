import { Game, PLAYER_COUNT, type GameSnapshot, type PlayerSetup } from "@/domain/Game";
import type { RandomSource } from "@/domain/random";

// ------------------------------------------------------------- helpers
// Players p0..p9 own countries c0..c9. The human is p3. Soldier values are
// 1,2,...,9,1 so c8 is "India" (value 9, conquest bonus 4) and c0/c9 are
// "Vatican"-like (value 1, bonus 2).

export function setups(): PlayerSetup[] {
  return Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    isHuman: i === 3,
    country: { code: `c${i}`, name: `Country ${i}`, soldierValue: (i % 9) + 1 },
  }));
}

/** A random source that always picks the given seat as first player. */
export function firstPlayerIs(seat: number): RandomSource {
  return { next: () => (seat + 0.5) / PLAYER_COUNT };
}

export function newGame(firstSeat = 0): Game {
  return Game.create(setups(), firstPlayerIs(firstSeat));
}

/** Builds a game in a chosen position by editing a snapshot (which is then fully validated). */
export function tweak(game: Game, edit: (s: GameSnapshot) => void): Game {
  const snap = game.snapshot();
  edit(snap);
  return Game.fromSnapshot(snap);
}

export function setSoldiers(s: GameSnapshot, code: string, soldiers: number): void {
  s.countries.find((c) => c.code === code)!.soldiers = soldiers;
}

export function setOwner(s: GameSnapshot, code: string, ownerId: string): void {
  s.countries.find((c) => c.code === code)!.ownerId = ownerId;
}

/** Plays a full lap of skipped turns and returns the order of players seen. */
export function turnOrder(game: Game, turns: number): string[] {
  const seen = [game.currentPlayerId];
  for (let i = 1; i < turns; i++) {
    game.endTurn();
    seen.push(game.currentPlayerId);
  }
  return seen;
}

/** Ends turns until play has gone once round the table and is back with the player who started. */
export function lap(game: Game): void {
  const start = game.currentPlayerId;
  do game.endTurn();
  while (game.currentPlayerId !== start);
}

/** Attacker (current player) beats the defender's last soldier and settles the conquest. */
export function conquer(game: Game, attacker: string, defender: string, extra = 0) {
  game.beginAttack(attacker, defender);
  game.applyBattleRound(attacker, defender, 0, game.getCountry(defender).soldiers);
  return game.resolveConquest(attacker, defender, extra);
}
