import population from "../../data/worldometers-population-2026.json";
import reference from "../../data/country-reference.json";
import type { CountryRecord } from "@/domain/ports";
import { buildCountryRecords } from "./countryRecords";

// Note: "../../data" is the project's data/ folder at the top level (the committed country files),
// not this src/data layer.

/** The 234 countries from the two committed data files, with soldier values worked out. */
export function loadCountryRecords(): CountryRecord[] {
  return buildCountryRecords(population, reference);
}
