import type { CountryRecord } from "@/domain/ports";
import { soldierValueFromPopulation } from "@/domain/soldierValue";

export interface PopulationFile {
  rows: { rank: number; name: string; population: number }[];
}

export interface ReferenceFile {
  countries: { sourceRank: number; sourceName: string; code: string; name: string; continent: string; flag: string }[];
}

/**
 * Joins the Worldometers population rows with the country reference rows (same order, same names) and
 * works out each soldier value. The seed script and the in-memory country repository both use this, so
 * the fake and the real data cannot disagree.
 */
export function buildCountryRecords(population: PopulationFile, reference: ReferenceFile): CountryRecord[] {
  if (population.rows.length !== reference.countries.length) {
    throw new Error(`Population has ${population.rows.length} rows but the reference has ${reference.countries.length}`);
  }
  return population.rows.map((row, i) => {
    const ref = reference.countries[i];
    if (ref.sourceRank !== row.rank || ref.sourceName !== row.name) {
      throw new Error(`Row ${row.rank} "${row.name}" does not match reference "${ref.sourceName}" (rank ${ref.sourceRank})`);
    }
    return {
      code: ref.code,
      name: ref.name,
      sourceName: ref.sourceName,
      sourceRank: row.rank,
      population: row.population,
      soldierValue: soldierValueFromPopulation(row.population),
      continent: ref.continent,
      flag: ref.flag,
    };
  });
}
