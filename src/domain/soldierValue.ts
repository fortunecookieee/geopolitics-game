// Upper population limit (inclusive) for each soldier value, from the brief.
// A population above the last limit is worth MAX_SOLDIER_VALUE.
const SOLDIER_TABLE: ReadonlyArray<{ upTo: number; soldiers: number }> = [
  { upTo: 5_000_000, soldiers: 1 },
  { upTo: 10_000_000, soldiers: 2 },
  { upTo: 25_000_000, soldiers: 3 },
  { upTo: 50_000_000, soldiers: 4 },
  { upTo: 75_000_000, soldiers: 5 },
  { upTo: 100_000_000, soldiers: 6 },
  { upTo: 125_000_000, soldiers: 7 },
  { upTo: 150_000_000, soldiers: 8 },
];

export const MAX_SOLDIER_VALUE = 9;

/** How many soldiers a country starts with, based on its population. */
export function soldierValueFromPopulation(population: number): number {
  if (!Number.isFinite(population) || population < 0) {
    throw new RangeError(`Population must be a non-negative number, got ${population}`);
  }
  const band = SOLDIER_TABLE.find((row) => population <= row.upTo);
  return band ? band.soldiers : MAX_SOLDIER_VALUE;
}
