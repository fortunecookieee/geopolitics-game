import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { soldierValueFromPopulation } from "@/domain/soldierValue";

// Checks the committed country data files (task 3.1 / assumption A4) so a bad edit or refresh is caught.
const read = (name: string) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));
const population = read("worldometers-population-2026.json") as {
  _meta: { source: string; url: string; retrievedOn: string; rowCount: number };
  rows: { rank: number; name: string; population: number }[];
};
const reference = read("country-reference.json") as {
  _meta: { licence: string; referenceData: string; populationRetrievedOn: string };
  countries: { sourceRank: number; sourceName: string; code: string; name: string; continent: string; flag: string }[];
};

describe("Worldometers population file", () => {
  it("records its source, address and retrieval date", () => {
    expect(population._meta.source).toMatch(/Worldometers/);
    expect(population._meta.url).toBe("https://www.worldometers.info/world-population/population-by-country/");
    expect(population._meta.retrievedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("has 234 rows, numbered 1 to 234, sorted from largest to smallest, with no duplicate names", () => {
    expect(population._meta.rowCount).toBe(234);
    expect(population.rows).toHaveLength(234);
    population.rows.forEach((row, i) => {
      expect(row.rank).toBe(i + 1);
      expect(Number.isInteger(row.population) && row.population > 0).toBe(true);
      if (i > 0) expect(row.population).toBeLessThanOrEqual(population.rows[i - 1].population);
    });
    expect(new Set(population.rows.map((r) => r.name)).size).toBe(234);
  });

  it("gives every country a soldier value from 1 to 9, matching the brief's examples", () => {
    const value = (name: string) => soldierValueFromPopulation(population.rows.find((r) => r.name === name)!.population);
    for (const row of population.rows) {
      const v = soldierValueFromPopulation(row.population);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(9);
    }
    expect(value("India")).toBe(9); // the brief's example
    expect(value("Holy See")).toBe(1); // the brief's Vatican City example
    expect(value("South Africa")).toBe(5);
  });
});

describe("country reference file", () => {
  it("covers every population row exactly once, in the same order", () => {
    expect(reference.countries).toHaveLength(234);
    reference.countries.forEach((c, i) => {
      expect(c.sourceRank).toBe(population.rows[i].rank);
      expect(c.sourceName).toBe(population.rows[i].name);
    });
  });

  it("has a unique two-letter code, a unique display name, a continent and a flag for every country", () => {
    const continents = new Set(["Africa", "Asia", "Europe", "North America", "South America", "Oceania", "Antarctic"]);
    for (const c of reference.countries) {
      expect(c.code).toMatch(/^[A-Z]{2}$/);
      expect(continents.has(c.continent), `${c.name}: ${c.continent}`).toBe(true);
      expect(c.flag).toBe(String.fromCodePoint(...[...c.code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)));
    }
    expect(new Set(reference.countries.map((c) => c.code)).size).toBe(234);
    expect(new Set(reference.countries.map((c) => c.name)).size).toBe(234);
  });

  it("shows Vatican City but keeps the original name, and only that name was changed", () => {
    const changed = reference.countries.filter((c) => c.name !== c.sourceName);
    expect(changed).toEqual([expect.objectContaining({ sourceName: "Holy See", name: "Vatican City", code: "VA" })]);
  });

  it("carries the credit and licence for the data it was built from", () => {
    expect(reference._meta.licence).toMatch(/ODbL|Open Database License/);
    expect(reference._meta.referenceData).toMatch(/world-countries/);
    expect(reference._meta.populationRetrievedOn).toBe(population._meta.retrievedOn);
  });
});
