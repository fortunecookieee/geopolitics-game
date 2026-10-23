import { MAX_SOLDIER_VALUE } from "./soldierValue";

const SOLDIERS_PER_COUNTRY = 2;
const MIN_CONQUEST_BONUS = 2;

/** Pure number-crunching for reinforcements and conquest bonuses. It places nothing. */
export class ReinforcementCalculator {
  /**
   * Soldiers a player receives at the start of their turn.
   * Round 1: none. From round 2: 2 per country controlled. Eliminated (0 countries): none.
   */
  static reinforcements(round: number, countriesControlled: number): number {
    if (!Number.isInteger(round) || round < 1) {
      throw new RangeError(`Round must be a whole number from 1 upwards, got ${round}`);
    }
    if (!Number.isInteger(countriesControlled) || countriesControlled < 0) {
      throw new RangeError(
        `Countries controlled must be a whole number from 0 upwards, got ${countriesControlled}`,
      );
    }
    if (round === 1) return 0;
    return countriesControlled * SOLDIERS_PER_COUNTRY;
  }

  /**
   * Soldiers gained for conquering a country: max(2, floor(value / 2)).
   * `soldierValue` is the country's population-based starting value (1 to 9),
   * not the soldiers it currently has.
   */
  static conquestBonus(soldierValue: number): number {
    if (!Number.isInteger(soldierValue) || soldierValue < 1 || soldierValue > MAX_SOLDIER_VALUE) {
      throw new RangeError(
        `Soldier value must be a whole number from 1 to ${MAX_SOLDIER_VALUE}, got ${soldierValue}`,
      );
    }
    return Math.max(MIN_CONQUEST_BONUS, Math.floor(soldierValue / 2));
  }
}
