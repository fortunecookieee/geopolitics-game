// One-off script (run by hand, not part of the app): matches each Worldometers row to an ISO country
// code, display name, continent and flag using the `world-countries` dataset (ODbL, see data/README.md),
// and saves the result as plain data in data/country-reference.json.
//   npm run build-country-reference
// A row is only accepted when the match is certain: an exact name match, or an explicit entry in
// ALIASES below (each one checked against the dataset). Anything else is reported, never guessed.
import { readFileSync, writeFileSync } from "node:fs";
import countries from "world-countries";

type Row = { rank: number; name: string; population: number };

const population = JSON.parse(readFileSync(new URL("../data/worldometers-population-2026.json", import.meta.url), "utf8")) as {
  _meta: { retrievedOn: string };
  rows: Row[];
};

/** Worldometers name -> ISO 3166-1 alpha-2 code, for names that differ from the dataset's names. */
const ALIASES: Record<string, string> = {
  Turkey: "TR", // the dataset says Türkiye
  "Côte d'Ivoire": "CI", // the dataset says Ivory Coast
  "Czech Republic (Czechia)": "CZ",
  Congo: "CG", // Republic of the Congo (6.6 million). The separate "DR Congo" row is CD.
  Macao: "MO",
  "Cabo Verde": "CV",
  "St. Vincent & Grenadines": "VC",
  "U.S. Virgin Islands": "VI",
  "Faeroe Islands": "FO",
  "Turks and Caicos": "TC",
  "Saint Helena": "SH", // the dataset says Saint Helena, Ascension and Tristan da Cunha
  "Holy See": "VA",
};

/** Display names that differ from the source name (kept in `sourceName`). */
const DISPLAY_NAMES: Record<string, string> = {
  "Holy See": "Vatican City", // the name the brief uses
};

const normalise = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

const byCode = new Map(countries.map((c) => [c.cca2, c]));
const byName = new Map<string, string[]>();
for (const c of countries) {
  for (const n of new Set([c.name.common, c.name.official])) {
    const key = normalise(n);
    byName.set(key, [...(byName.get(key) ?? []), c.cca2]);
  }
}

/** A flag emoji is just two "regional indicator" letters, so it can be built from the ISO code. */
const flagFromCode = (code: string) => String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));

function continentOf(c: (typeof countries)[number]): string {
  if (c.region === "Americas") return c.subregion === "South America" ? "South America" : "North America";
  return c.region;
}

const matched: { row: Row; code: string; how: "exact" | "alias" }[] = [];
const unmatched: { row: Row; why: string; candidates: string[] }[] = [];

for (const row of population.rows) {
  const alias = ALIASES[row.name];
  if (alias) {
    if (!byCode.has(alias)) throw new Error(`Alias for "${row.name}" points at unknown code ${alias}`);
    matched.push({ row, code: alias, how: "alias" });
    continue;
  }
  const hits = [...new Set(byName.get(normalise(row.name)) ?? [])];
  if (hits.length === 1) matched.push({ row, code: hits[0], how: "exact" });
  else {
    // Suggestions only (never used): dataset names that share a word with the row.
    const words = normalise(row.name).split(" ").filter((w) => w.length > 3);
    const candidates = countries
      .filter((c) => words.some((w) => normalise(c.name.common + " " + c.name.official).split(" ").includes(w)))
      .map((c) => `${c.cca2} ${c.name.common}`)
      .slice(0, 4);
    unmatched.push({ row, why: hits.length === 0 ? "no exact match" : `ambiguous: ${hits.join(", ")}`, candidates });
  }
}

const codes = matched.map((m) => m.code);
const duplicates = [...new Set(codes.filter((c, i) => codes.indexOf(c) !== i))];

console.log(`Matched with certainty: ${matched.length} of ${population.rows.length}`);
console.log(`  exact name: ${matched.filter((m) => m.how === "exact").length}, explicit alias: ${matched.filter((m) => m.how === "alias").length}`);
if (duplicates.length > 0) console.log(`DUPLICATE CODES (two rows claim the same country): ${duplicates.join(", ")}`);
console.log(`NOT matched: ${unmatched.length}`);
for (const u of unmatched) {
  console.log(`  #${u.row.rank} "${u.row.name}" (${u.row.population.toLocaleString("en")}): ${u.why}${u.candidates.length ? `  | maybe: ${u.candidates.join("; ")}` : ""}`);
}

if (unmatched.length > 0 || duplicates.length > 0) {
  console.log("\nNothing saved: resolve the rows above first.");
  process.exit(1);
}

const out = {
  _meta: {
    purpose: "Maps each Worldometers row to an ISO code, display name, continent and flag.",
    populationFile: "data/worldometers-population-2026.json",
    populationRetrievedOn: population._meta.retrievedOn,
    referenceData: "world-countries 5.1.0 by mledoze, https://github.com/mledoze/countries",
    licence: "Open Database License (ODbL), https://opendatacommons.org/licenses/odbl/1-0/ . This file is a derived database and is shared under the same licence.",
    continent: "Africa, Asia, Europe, Oceania and Antarctic follow the dataset's region. 'Americas' is split into North America (North, Central, Caribbean) and South America by the dataset's subregion.",
  },
  countries: matched.map(({ row, code }) => {
    const c = byCode.get(code)!;
    const flag = flagFromCode(code);
    if (c.flag && c.flag !== flag) throw new Error(`${code}: dataset flag ${c.flag} differs from ${flag}`);
    return {
      sourceRank: row.rank,
      sourceName: row.name,
      code,
      name: DISPLAY_NAMES[row.name] ?? row.name,
      continent: continentOf(c),
      flag,
    };
  }),
};
writeFileSync(new URL("../data/country-reference.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log("\nSaved data/country-reference.json");
